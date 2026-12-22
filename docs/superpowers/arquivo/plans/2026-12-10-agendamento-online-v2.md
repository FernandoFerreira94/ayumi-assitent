# Agendamento online v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Link público /s/<nome> v2: lembrar o celular, início com histórico, pagar adiantado, aprovar com pagamento, período 7/14/30, fila de espera com convite no WhatsApp e Ajustes com chave e ícone.

**Architecture:** Tudo dentro de `features/public-booking` (regras puras + funções de banco com `withTenant`) e das telas `/s/[slug]` e `ajustes/agendamento`. Reaproveita `openCharge`/`/p/<token>` do Mercado Pago, `sendBookingNow`, `matchWaitlist`/`notifyWaitlist` e o worker de pagamentos. Uma migration aditiva (0132).

**Tech Stack:** Next.js 16 (server actions), React 19, Tailwind 4, Drizzle + Postgres (RLS), vaul, vitest, Playwright, pg-boss.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-10-agendamento-online-v2-design.md` (prancha em `docs/superpowers/arquivo/specs/assets/2026-12-10-agendamento-online-v2.html`). Ficha: `docs/modulos/agendamento-online.md`.

## Global Constraints
- Migration: `src/db/migrations/0132_public_booking_v2.sql`; só colunas aditivas com default/nulas e 1 tabela nova com RLS `tenant_isolation` (cópia da policy de `public_booking_codes`). Atualizar `src/db/schema.ts`.
- Dados por estabelecimento só em `withTenant`; página pública nunca devolve nome/id de outro cliente nem id de agendamento.
- Erros só do catálogo `src/lib/errors.ts`; ações devolvem `ok()/fail()`; toda ação com carregando, erro e sucesso visíveis (`notify` do `components/feedback/toast`).
- UI: ícones só de `components/ui/Icon.tsx` (`IconTile`/`TileTitle`); edição em folha vaul (`sheetClass`, `useSheetSide`, `repositionInputs={false}`); campo com fonte >= 16 px; visual leve; textos neutros ("o cliente", "estabelecimento").
- Valores: período `7 | 14 | 30` (padrão 14); cookie do aparelho 180 dias; reserva aguardando pagamento 30 min; convite da fila no máximo 5 por horário e 1 por pessoa a cada 24 h.
- Log via `src/lib/log.ts`, nunca telefone completo, token ou texto de mensagem.
- Banco de teste: `DATABASE_URL=postgres://postgres:postgres@localhost:5432/assist_test` (já migrado; rodar `pnpm db:migrate` depois da Task 1).
- Ao final de cada task: `pnpm typecheck && pnpm lint` + testes da task.

## Review Focus
1. Cookie de aparelho de OUTRO estabelecimento ou vencido → tratado como sem aparelho (pede código), nunca mostra histórico. Teste na Task 2.
2. Dois clientes pagando o mesmo horário ao mesmo tempo → o 2º recebe SLOT_TAKEN (a reserva ocupa o horário). Teste na Task 4.
3. Pagamento aprovado depois que a reserva venceu e o horário foi liberado → não ressuscita o horário; o valor vira crédito pelo caminho existente (`late_credit`). Teste na Task 5.
4. Convite da fila para cliente com SAIR (`opted_out_at`) ou sem telefone → não manda. Teste na Task 7.
5. Link do convite com horário já pego ou fora do período → página mostra "Esse horário já foi pego" e a lista de horários. Teste e2e na Task 8.

---

### Task 1: Migration 0132 e configurações (período, pagar tudo, fila)

**Files:**
- Create: `src/db/migrations/0132_public_booking_v2.sql`
- Modify: `src/db/schema.ts` (tenants, appointments, waitlistEntries, nova `publicBookingDevices`)
- Modify: `src/features/public-booking/settings.ts`, `src/features/public-booking/actions.ts`
- Modify: `src/features/public-booking/public.ts` (janela por estabelecimento), `src/features/public-booking/book.ts` (janela)
- Test: `tests/db/public-settings-v2.test.ts`, ajustar `tests/db/public-booking-read.test.ts` se usar 14 fixo

**Interfaces:**
- Produces: colunas `tenants.publicWindowDays: 7|14|30`, `tenants.publicPayFull: boolean`, `tenants.publicWaitlistOn: boolean`, `appointments.publicHoldUntil: Date|null`, `waitlistEntries.invitedAt: Date|null`, tabela `publicBookingDevices { id, tenantId, phoneE164, tokenHash, expiresAt, lastUsedAt, createdAt }`.
- Produces: `PublicSettingsInput = { on; slug; needsOk; serviceIds; windowDays: 7|14|30; payFull: boolean; waitlistOn: boolean }`; `PublicSettings` ganha `windowDays`, `payFull`, `waitlistOn`, `payOnline: boolean` (= `depositMode === "mercadopago"` e conta `payment_accounts.status = 'active'`), `waitlistCount: number` (entradas `waiting`).
- Produces: `togglePublicBookingAction(on: boolean): Promise<ActionResult>` (liga/desliga sem mexer no resto; ligar exige slug salvo e WhatsApp, mesmas regras de `savePublicSettings`).
- Produces: `tenantBySlug` devolve também `windowDays`, `payFull`, `waitlistOn`, `needsOk`.

- [ ] **Step 1: Escrever os testes** em `tests/db/public-settings-v2.test.ts` (copiar o setup de `tests/db/public-booking-read.test.ts`):
  - `salva e lê windowDays/payFull/waitlistOn` → `loadPublicSettings` devolve `{ windowDays: 30, payFull: true, waitlistOn: false }` depois de salvar.
  - `windowDays fora de 7/14/30 → VALIDATION` (`savePublicSettings` com 10 → `{ ok:false, code:"VALIDATION", field:"windowDays" }`).
  - `payFull com needsOk true é gravado como false` (pagar tudo só vale com "Na hora").
  - `loadPublicSlots respeita a janela`: com `windowDays: 7`, nenhum dia devolvido > hoje+6; com 30, aparece dia hoje+20.
  - `bookPublic fora da janela → SLOT_TAKEN` (data hoje+10 com janela 7).
  - `togglePublicBooking` (testar a função de core `setPublicBookingOn(tx, tenantId, on)`) liga sem apagar slug e falha `VALIDATION` sem slug.
- [ ] **Step 2: Rodar e ver falhar:** `pnpm exec vitest run tests/db/public-settings-v2.test.ts` → FAIL.
- [ ] **Step 3: Migration** com os ALTER/CREATE do spec (seção Dados), CHECK `public_window_days in (7,14,30)`, `GRANT UPDATE (public_window_days, public_pay_full, public_waitlist_on) ON tenants TO app_user`, `GRANT UPDATE (invited_at) ON waitlist_entries TO app_user` (conferir se o GRANT da tabela já cobre: se cobre, comentar), tabela de aparelhos com índice `(tenant_id, phone_e164)`, RLS + FORCE + policy, `GRANT SELECT, INSERT, UPDATE (last_used_at, expires_at), DELETE`. Cabeçalho com rollback comentado (padrão da 0130). Rodar `pnpm db:migrate`.
- [ ] **Step 4: Implementar** schema, `settings.ts` (`setPublicBookingOn`, campos novos), action `togglePublicBookingAction` (mesmo padrão de `savePublicSettingsAction`, com `whatsappState` ao vivo ao ligar), troca do `PUBLIC_DAYS` fixo por `t.windowDays` em `public.ts` e `book.ts`.
- [ ] **Step 5: Rodar** os testes novos + `tests/db/public-book.test.ts tests/db/public-booking-read.test.ts` → PASS.
- [ ] **Step 6: Commit** `feat(agendamento-online): período 7/14/30, pagar tudo e fila nas configurações (0132)`.

### Task 2: Lembrar o celular (aparelho) e início com histórico

**Files:**
- Create: `src/features/public-booking/identity.ts`, `src/features/public-booking/home.ts`
- Modify: `src/features/public-booking/otp.ts` (`verifyCode` com `remember`), `src/features/public-booking/book.ts` (aceitar aparelho), `src/app/s/[slug]/actions.ts`
- Test: `tests/db/public-device.test.ts`, `tests/db/public-home.test.ts`

**Interfaces:**
- Produces (`identity.ts`): `DEVICE_DAYS = 180`; `deviceCookieName(slug: string): string` → `` `bb_s_${slug}` ``; `createDevice(tx, tenantId, phone, now): Promise<string>` (token `randomBytes(32).base64url`, guarda `hashTicket(token)`); `deviceIdentity(tx, tenantId, token, now): Promise<{ phone: string } | null>` (não vencido; atualiza `last_used_at`); `forgetDevice(tx, tenantId, token): Promise<void>`.
- Produces: `verifyCode(slug, phone, code, now, opts?: { remember?: boolean })` → `{ ticket, knownName, deviceToken: string | null }`.
- Produces: `bookPublic`/`joinWaitlistPublic` aceitam `ticket?: string; device?: string` (exatamente um). Com `device`: `deviceIdentity` dá o telefone e nada é gasto; inválido → `TICKET_INVALID`.
- Produces (`home.ts`): `ClientHome = { firstName: string; next: { date: string; time: string; service: string } | null; visits: { date: string; service: string; serviceId: string | null; priceCents: number }[]; total: number }`; `loadClientHome(slug: string, token: string, now: Date): Promise<ClientHome | null>` (null = aparelho inválido ou cliente sem ficha). `next` = menor `starts_at > now` com status vivo; `visits` = 2 últimos `done`, mais recente primeiro; `total` = contagem de `done`.
- Produces (actions `/s/[slug]/actions.ts`): `verifyCodeAction(slug, phone, code, remember: boolean)` grava o cookie (httpOnly, secure em produção, sameSite "lax", path `/s/<slug>`, maxAge 180 dias) e não devolve o token ao navegador; `forgetDeviceAction(slug)` apaga linha e cookie; `bookAction`/`joinWaitlistAction` usam o cookie quando não vier `ticket`.

- [ ] **Step 1: Testes** `public-device.test.ts`: `verifyCode com remember devolve deviceToken e grava só o hash`; `deviceIdentity com token de outro estabelecimento → null` (Review Focus 1); `vencido → null`; `bookPublic com device agenda e pode agendar de novo com o mesmo device`; `forgetDevice → deviceIdentity null`. `public-home.test.ts`: `próximo horário e 2 últimas visitas em ordem`, `cancelados não entram`, `total conta só done`, `não devolve id de agendamento` (chaves do objeto só as do tipo).
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar** `identity.ts`, `home.ts`, mudanças em `otp.ts`/`book.ts` (um resolvedor `phoneFor(tx, tenantId, { ticket, device }, now)` no lugar de `consumeTicket` direto) e nas actions.
- [ ] **Step 4: Rodar** os testes novos + `tests/db/public-otp.test.ts tests/db/public-book.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(agendamento-online): lembrar o celular e início com histórico`.

### Task 3: Ícone `calLink` e tela de Ajustes (chave no cartão + folha "Como funciona")

**Files:**
- Modify: `src/components/ui/Icon.tsx` (ícone `calLink`: calendário com elos, paths da prancha), `src/features/settings/sections.ts` (`agendamento` usa `calLink`)
- Modify: `src/features/public-booking/SettingsSheet.tsx` (ou dividir em `OnlineCard.tsx` + `HowSheet.tsx`), `src/app/(app)/ajustes/agendamento/page.tsx`
- Test: `tests/e2e/agendamento-online.spec.ts` (bloco Ajustes)

**Interfaces:**
- Consumes: `togglePublicBookingAction`, `PublicSettings` (Task 1).

- [ ] **Step 1: Teste e2e** (celular e desktop): abre `/ajustes/agendamento`, vê `Agendamento online` com a chave; desliga pela chave → toast "Agendamento online desligado"; abre "Editar" → folha com títulos "Quando o horário vale", "Agenda aberta para os próximos", "Pagamento pelo link", "Fila de espera", "Serviços no link"; escolhe "30 dias" e Salvar → o resumo mostra "Próximos 30 dias".
- [ ] **Step 2: Rodar** `pnpm test:e2e tests/e2e/agendamento-online.spec.ts --trace off` → FAIL no bloco novo.
- [ ] **Step 3: Implementar** conforme prancha telas 1 e 2: cartão 1 (`IconTile` lg `calLink` blue, título, "Clientes marcam sozinhos", `Switch` otimista com reversão em erro, link `bubbly.app.br/s/<slug>` (usar `window.location.host`), Compartilhar via `navigator.share` com fallback para copiar, Copiar link); cartão 2 "Como funciona" com linhas Confirmação (Na hora | Espera meu ok), Agenda aberta (Próximos N dias), Pagamento ("Sinal ou total" se payFull e payOnline; "No atendimento" se não; "Decide ao aprovar" se needsOk), Fila de espera ("Ligada · N na fila" | "Desligada"), Serviços no link ("X de Y"); folha com segmentos e chaves; "Pagamento pelo link" escondido quando "Espera meu ok"; sem `payOnline` mostra botão "Conectar Mercado Pago" (`/pagamentos?aba=configurar`). Sem WhatsApp: chave desabilitada e "Conectar o WhatsApp" (comportamento atual). Endereço continua na folha (bloco "Endereço do link", ícone `link`).
- [ ] **Step 4: Rodar** e2e do arquivo → PASS; `pnpm typecheck && pnpm lint`.
- [ ] **Step 5: Commit** `feat(agendamento-online): chave e ícone no cartão e folha Como funciona`.

### Task 4: Pagar adiantado pelo link (reserva de 30 min)

**Files:**
- Create: `src/features/public-booking/pay-rules.ts` (puro)
- Modify: `src/features/public-booking/book.ts`, `src/features/public-booking/public.ts` (serviço com sinal agendável quando há pagamento online), `src/features/payments/charges.ts` (`openCharge` com teto de validade), `src/features/messaging/booking-send.ts` (não manda agendamento com `public_hold_until`), `src/app/s/[slug]/actions.ts`
- Test: `tests/unit/public-pay-rules.test.ts`, `tests/db/public-pay.test.ts`

**Interfaces:**
- Produces (`pay-rules.ts`): `type PublicPay = "local" | "deposit" | "full"`; `HOLD_MINUTES = 30`; `payOptions(svc: { depositRequired: boolean }, cfg: { needsOk: boolean; payFull: boolean; payOnline: boolean }): PublicPay[]` — needsOk → `["local"]`; sem sinal: `["local", ...(payFull&&payOnline ? ["full"] : [])]`; com sinal: payOnline ? `["deposit", ...(payFull ? ["full"] : [])]` : `[]` (vazio = "Chame no WhatsApp"); `payAmount(pay, priceCents, depositPct): number` (deposit = `Math.round(price*pct/100)`, full = price, local = 0).
- Produces: `openCharge(tx, appointmentId, now?, opts?: { maxExpiry?: Date })` — validade = `min(chargeExpiry(...), opts.maxExpiry)`; se o resultado der menos de 30 min continua `null` como hoje, exceto quando `maxExpiry` é exatamente `now+30min` (aceitar `>= 30 min - 1 s`).
- Produces: `bookPublic(..., input.pay?: PublicPay)` (padrão `"local"`) → `ok({ status, payUrl: string | null })`. Pagamento: `status=pending_confirmation`, `depositRequestedCents=payAmount`, `publicHoldUntil=now+30min`, cobrança aberta na mesma transação depois do INSERT; sem cobrança possível (`openCharge` null) → `abort("PAY_LINK_OFF")`. `payUrl = payLinkUrl(linkToken)` (`features/payments/urls`).
- Produces: `PublicService.payOptions: PublicPay[]` e `priceCents`/`depositCents` na página; `loadPublicSlots` aceita serviço com sinal quando `payOptions` não é vazio.

- [ ] **Step 1: Testes unit** `payOptions` (5 combinações acima) e `payAmount` (30% de 6500 = 1950; full = 6500; local = 0).
- [ ] **Step 2: Testes db** `public-pay.test.ts` com gateway/conta MP falsos como em `tests/db/` de pagamentos (procurar fixture existente com `paymentAccounts`): `full grava pending + hold 30 min + charge open de 6500 com expiresAt <= now+30min e devolve payUrl`; `deposit em serviço com sinal`; `full sem payFull → VALIDATION`; `deposit sem MP → NEEDS_WHATSAPP`; `segundo cliente no mesmo horário reservado → SLOT_TAKEN` (Review Focus 2); `sendBookingNow com hold → não envia` (resultado skipped).
- [ ] **Step 3: Rodar** → FAIL.
- [ ] **Step 4: Implementar.**
- [ ] **Step 5: Rodar** testes novos + `tests/db/public-book.test.ts` + testes de `openCharge` existentes (`grep -l openCharge tests -r`) → PASS.
- [ ] **Step 6: Commit** `feat(agendamento-online): pagar sinal ou tudo adiantado pelo link`.

### Task 5: Reserva vencida libera o horário (worker) e pagamento zera a reserva

**Files:**
- Create: `src/features/public-booking/holds.ts`
- Modify: `src/features/payments/charges.ts` (`applyProviderPayment` confirmado → `publicHoldUntil = null`), `src/worker/index.ts` (chamar na fila de pagamentos, depois de `runPaymentsSync`)
- Test: `tests/db/public-holds.test.ts`

**Interfaces:**
- Produces: `releaseExpiredHolds(now: Date, push: PushPort | null): Promise<{ released: number }>` — por estabelecimento (`getDb` para listar tenants com hold vencido, depois `withTenant`): horários com `public_hold_until <= now`, `status = 'pending_confirmation'` e pago (`appointmentPaidCents`) < `deposit_requested_cents` → `setStatus(tx, id, "cancelled", now, null, false)`, zera `public_hold_until`, cancela cobrança aberta (`status: "cancelled"`); push à dona `"<Primeiro nome> não pagou"`, corpo `"O horário de <openingLabel> ficou livre de novo."`, url `/agenda?d=<dia>`, tag `reserva-link-vencida`.

- [ ] **Step 1: Testes:** `libera hold vencido não pago`; `não mexe em hold ainda no prazo`; `não mexe em hold pago`; `pagamento aprovado zera public_hold_until`; `pagamento depois da liberação vira crédito e não reabre o horário` (Review Focus 3: `applyProviderPayment` devolve `late_credit` e o status continua `cancelled`).
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** `feat(agendamento-online): reserva do link vence em 30 min e libera o horário`.

### Task 6: Aprovar com pagamento ("Espera meu ok")

**Files:**
- Modify: `src/features/public-booking/approval.ts`, `src/features/public-booking/actions.ts`, `src/features/notifications/NotificationsSheet.tsx`
- Create: `src/features/public-booking/ApproveSheet.tsx`
- Test: `tests/db/public-awaiting-owner.test.ts` (casos novos), e2e no bloco do sino se houver

**Interfaces:**
- Produces: `type ApprovePay = { kind: "none" } | { kind: "deposit"; cents: number } | { kind: "full" }`; `approvePublicBooking(tx, appointmentId, pay: ApprovePay = { kind: "none" })` — none → `confirmed`; deposit/full → `status` fica `pending_confirmation`, `depositRequestedCents` = cents (1..price) ou price; `awaitingOwner=false`. Fora disso `VALIDATION`.
- Produces: `approvePublicBookingAction(id: string, pay?: ApprovePay)`; `approveInfoAction(id): Promise<{ client: string; service: string; whenLabel: string; priceCents: number; suggestedDepositCents: number } | null>` (sinal sugerido = `round(price * tenants.deposit_pct / 100)`).

- [ ] **Step 1: Testes db:** `aprovar com sinal deixa pending e deposit_requested`; `aprovar com full usa o preço`; `sinal 0 ou maior que o preço → VALIDATION`; os casos atuais continuam passando.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** a regra e a folha (tela 3 da prancha: título com `IconTile` bell orange "Pedido pelo link", linha cliente · serviço · quando · valor, "Pedir pagamento?" com 3 opções em rádio, campo de valor do sinal com `maskMoney` (procurar o helper usado no Sinal do agendar) e fonte 16 px, rodapé Recusar | Aprovar com carregando). O botão Aprovar do sino abre a folha; Recusar continua direto.
- [ ] **Step 4: Rodar** testes + `pnpm typecheck && pnpm lint` → PASS.
- [ ] **Step 5: Commit** `feat(agendamento-online): ao aprovar, escolher sinal, total ou sem pagamento`.

### Task 7: Convite da fila de espera pelo WhatsApp

**Files:**
- Create: `src/features/waitlist/invite.ts`, `src/features/waitlist/invite-text.ts` (puro)
- Modify: `src/features/waitlist/run.ts` (chamar o convite depois do push, para as `fresh`)
- Test: `tests/unit/waitlist-invite-text.test.ts`, `tests/db/waitlist-invite.test.ts`

**Interfaces:**
- Produces: `INVITE_MAX_PER_SLOT = 5`; `INVITE_EVERY_MS = 24 * 3_600_000`; `inviteText(firstName: string, service: string, date: string, time: string, url: string): string` → exatamente `` `Oi, ${firstName}! Abriu um horário de ${service} ${phrase}. Quer? Garanta aqui: ${url}\nVale para quem confirmar primeiro.` `` onde `phrase` = `openingPhrase(date,time)` + data `dd/mm` (ex.: "na quinta, 11/12, às 14h"; ajustar `openingPhrase` só se necessário, sem mudar o texto do aviso da dona); `inviteUrl(origin, slug, serviceId, date, time)` → `${origin}/s/${slug}?servico=${serviceId}&dia=${date}&hora=${time}`.
- Produces: `inviteWaitlist(tx: Tx, tenantId: string, openings: WaitlistOpening[], now: Date, deps?: { port: MessagingPort | null }): Promise<{ sent: number }>` — só se `public_booking_on && public_waitlist_on && public_slug`; só horários até `public_window_days`; por horário até 5 entradas na ordem da fila com `invited_at` nulo ou anterior a `now-24h`, cliente com telefone e `opted_out_at` nulo (Review Focus 4); envia por `sendDirect`, grava `recordMessage` (kind `"reminder"` ou o mais próximo existente para mensagem automática) e `invited_at = now`. Origem = env `APP_URL`/`BETTER_AUTH_URL` (usar o helper que `payLinkUrl` usa). Falha de envio só loga.

- [ ] **Step 1: Testes:** texto exato; URL; `não convida com chave desligada`; `máx 5 por horário`; `não convida de novo antes de 24 h`; `pula SAIR e sem telefone`; `fora da janela não convida`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** (porta falsa nos testes, como em `tests/db/public-otp.test.ts`). **Step 4: Rodar** + `tests/db/waitlist*.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(lista-de-espera): convite pelo WhatsApp quando abre horário`.

### Task 8: Página pública v2 (/s/[slug])

**Files:**
- Modify: `src/app/s/[slug]/page.tsx` (lê cookie → `loadClientHome`; `searchParams` servico/dia/hora), `src/app/s/[slug]/BookingFlow.tsx` (pode dividir em `ClientHomeCard.tsx`, `PayStep.tsx`)
- Test: `tests/e2e/agendamento-online.spec.ts`

**Interfaces:**
- Consumes: `ClientHome`, `verifyCodeAction(..., remember)`, `forgetDeviceAction`, `PublicService.payOptions`, `bookAction` → `{ status, payUrl }`, `PublicSettings.waitlistOn` via `loadPublicPage` (acrescentar `waitlistOn` e `windowDays` ao `PublicPage`).

- [ ] **Step 1: e2e** (celular e desktop, WhatsApp falso existente): 1ª vez com "Lembrar neste celular" → agenda; recarrega → "Olá, <nome>", "Seu próximo horário" e não pede código ao agendar de novo; "Não é você?" volta a pedir telefone; "Repetir" abre o dia do serviço; abrir `?servico=..&dia=..&hora=<ocupado>` → "Esse horário já foi pego" e os horários (Review Focus 5); com fila ligada o cartão "Não achou um bom horário?" aparece mesmo com vagas.
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar** telas 4–7 da prancha: títulos com `TileTitle` (serviço `scissors` pink, dia `calendar` blue, horário `clock` teal, WhatsApp `chat` green, pagamento `wallet` green, fila `hourglass` orange, olá `user` lavender); próximo horário em cartão roxo; visitas com "Repetir" e "Ver todas (N)" abrindo folha com a lista (`loadClientHome` com limite maior: acrescentar `visitsLimit` opcional); passo Confirmar mostra "Como quer pagar?" só se `payOptions.length > 1` ou a opção não é `local`; com `payUrl` faz `window.location.assign(payUrl)`; botão principal fixo embaixo com o resumo ("Continuar · qui 11/12 às 14:00"); "Lembrar neste celular" marcado por padrão.
- [ ] **Step 4: Rodar** e2e do arquivo + `pnpm typecheck && pnpm lint` → PASS.
- [ ] **Step 5: Commit** `feat(agendamento-online): página do cliente v2 com histórico, pagamento e fila`.

### Task 9: Documentação e privacidade

**Files:**
- Modify: `docs/modulos/agendamento-online.md`, `docs/modulos/vagas.md` (lista de espera: convite), `site/public/privacidade.html` (parágrafo do link: aparelho lembrado por 180 dias com cookie, histórico só no aparelho confirmado, pagamento pelo Mercado Pago do estabelecimento), `docs/decisoes/README.md` (linha da decisão)

- [ ] **Step 1:** Atualizar fichas (tabelas/colunas 0132, funções novas, job, cuidados) e privacidade.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && pnpm test` → tudo PASS; `graphify update .` se disponível.
- [ ] **Step 3: Commit** `docs(agendamento-online): ficha, privacidade e decisão da v2`.
