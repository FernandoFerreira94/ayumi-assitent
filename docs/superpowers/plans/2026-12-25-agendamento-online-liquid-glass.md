# Agendamento online em Liquid Glass: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tela única de Agendamento online em vidro, com Pix ou Mercado Pago "Em uso", e o link cobrando também pelo Pix próprio.

**Architecture:** um resolvedor puro do meio de receber (`PayWay`) alimenta página pública, gravação e ajustes. O Pix usa a reserva `public_hold_until` e o fluxo de `deposit_proofs` que já existem. A tela nova só aparece com `glassEnabled(userId)`; sem a chave fica `OnlineCard`.

**Tech Stack:** Next 16, React 19, Tailwind 4, Drizzle, Postgres com RLS, vaul, kit `src/components/liquid-glass` (não editar).

**Spec:** `docs/superpowers/specs/2026-12-25-agendamento-online-liquid-glass-design.md`

## Global Constraints
- Ler antes: `AGENTS.md`, `docs/regras-ui.md`, `docs/modulos/agendamento-online.md` e o arquivo do assunto da vez.
- Visual e textos: copiar da prancha (`/mnt/project-files/agendamento-online-liquid-glass/fonte/Novo.tsx` e `ao.css`), trocando estado falso por dados e ações reais.
- Textos em pt-BR, neutros ("o cliente"). Campo com fonte de 16 px ou mais, alvo de toque de 44 px. Sem dependência nova.
- Toda ação mostra carregando, sucesso (toast) e erro do catálogo `lib/errors.ts`; otimista volta atrás no erro.
- Actions: `requireWritableTenant`/`writableOrReadOnly` + `canAs(me, "salon.settings")`, zod, `withTenant`. Nunca chave Pix inteira em log.
- Sem a chave do vidro o HTML atual não muda.
- `HOLD_MINUTES = 30` (Mercado Pago) não muda; `PIX_HOLD_MINUTES = 120`; antecedência mínima do Pix 60 min; a reserva acaba 30 min antes do horário.
- Testes só no Postgres local `_test` (`docs`: AGENTS.md, "Git e ambiente"). Durante a tarefa, rodar só os testes tocados; suíte completa uma vez no fim.

## Review Focus
1. Comprovante chega e a IA fica em dúvida perto do fim das 2 h: o horário não pode ser liberado (Task 2).
2. Pessoa troca o meio de receber com o cliente na tela de pagar: vale o meio lido na gravação (Task 2).
3. Cliente fecha a tela do Pix e volta ao link: vê o código de novo (Task 3).
4. Dois ajustes tocados em sequência rápida: um não desfaz o outro (Task 4).
5. Mercado Pago caiu e não há chave Pix: nada aparece "Em uso" e o link segue agendando sem cobrar (Tasks 1 e 5).

---

### Task 1: Meio de receber e sinal geral

**Files:** Create `src/db/migrations/0166_public_deposit.sql` (conferir número na main), `src/features/public-booking/pay-way.ts`; Modify `src/db/schema.ts`, `pay-rules.ts`, `settings.ts`, `offers.ts`, `public.ts` (pasta `public-booking`); Test `tests/unit/public-pay-rules.test.ts`, `tests/db/public-booking-read.test.ts`

**Interfaces, produces:**
- `tenants.publicDeposit: boolean` (`public_deposit boolean NOT NULL DEFAULT false`; conferir se `app_user` precisa de GRANT de coluna, como a `0116`).
- `pay-rules.ts`: `type PayWay = "mercadopago" | "pix"`; `PIX_HOLD_MINUTES = 120`; `pixHoldUntil(startsAt: Date, now: Date): Date | null`; `canPayFor(startsAt, now, way: PayWay = "mercadopago"): boolean`; `asksDeposit(svc: { depositRequired: boolean; priceCents: number }, cfg: { deposit: boolean; pct: number; way: PayWay | null }): boolean`. `payOptions` recebe `way: PayWay | null` no lugar de `payOnline`.
- `pay-way.ts`: `salonPayWay(tx, tenantId): Promise<PayWay | null>`; `servicePayWay(tx, svc: { ownerProfessionalId: string | null }, salon: PayWay | null): Promise<PayWay | null>` (substitui `canChargeOnline`; `payee === "professional"` → `"pix"`). `payOnlineFor` continua para a tela atual e outros usos.
- `PublicService` ganha `way: PayWay | null` e `waitlist: boolean` (`!services.deposit_required`); `needsDeposit` passa a ser o resultado de `asksDeposit`.

- [ ] Testes unitários: `asksDeposit` é true com `depositRequired`; true com `deposit` geral + meio + pct 30 + preço 10000; false sem meio, com pct 0 ou com preço 0. `pixHoldUntil`: horário amanhã → agora + 120 min; em 90 min → horário − 30 min; em 59 min → null. `payOptions` com `way: "pix"` devolve `["deposit"]`, e com `payFull` `["deposit","full"]`; `needsOk` → `["local"]`.
- [ ] Testes de banco: `salonPayWay` com modo pix e chave válida → `"pix"`; chave ilegível ou vazia → null; Mercado Pago ativo → `"mercadopago"`; conta `revoked` sem chave → null e a página pública devolve `payOptions: ["local"]` com `publicDeposit` ligado.
- [ ] Rodar (falha), implementar, rodar (passa). Commit `feat(link): meio de receber e sinal geral`.

### Task 2: Agendar com Pix próprio

**Files:** Modify `public-booking/book.ts`, `public-booking/holds.ts`, `appointments/core.ts` (`afterPaymentChange`), `messaging/booking-send.ts`, `reminders/text.ts` (`depositLines`), `deposit-proofs/core.ts` (`requestDifference`); Test `tests/db/public-book.test.ts`, `tests/db/public-pix.test.ts` (novo)

**Interfaces, produces:** `type PixCharge = { code: string; amountCents: number; until: string }` (exportado de `pay-rules.ts`; `until` em ISO). `bookPublic` devolve `{ status, payUrl: string | null, pix: PixCharge | null }`.

- [ ] Testes (`public-pix.test.ts`):
  - pagar sinal com Pix → `pending_confirmation`, `deposit_requested_cents` = 30%, `public_hold_until` = agora + 2 h, `payUrl` null, `pix.code` = `pixCopyPaste(...)`, nenhuma linha em `payments_online`.
  - tela aberta com Mercado Pago e modo trocado para Pix antes de gravar → responde com `pix`, sem erro.
  - serviço de quem aluga com chave própria → código com a chave dele.
  - menos de 1 h para o horário → `VALIDATION` em `pay`.
  - a mensagem de agendamento sai na reserva por Pix e leva "O horário fica guardado até HH:MM."; na reserva do Mercado Pago continua sem sair.
  - comprovante que confere → `confirmed` e `public_hold_until` null; sinal marcado à mão → igual.
  - `releaseExpiredHolds` depois do prazo: sem comprovante → cancelado; com `deposit_proofs` em `short`/`unreadable` sem `resolved_at` e horário futuro → continua; depois de `dismissProof` → cancelado na rodada seguinte.
  - `requestDifference` → `public_hold_until` = máximo entre o atual e `pixHoldUntil(startsAt, now)`, só quando havia reserva.
- [ ] Implementar. O meio real é lido depois do `insertAppointment`, por `receiverOf` do profissional do atendimento: `professional` → Pix; senão `salonPayWay`. `afterPaymentChange` zera `publicHoldUntil` junto com `clearLink`. `deliverBooking` só pula a reserva quando `receiver.mode === "mercadopago"`.
- [ ] Rodar os dois arquivos + `tests/db/deposit*.test.ts`, `tests/db/payments-flow.test.ts`. Commit `feat(link): agendar pagando no Pix próprio`.

### Task 3: Tela do Pix para o cliente

**Files:** Create `src/app/s/[slug]/PixStep.tsx`; Modify `BookingFlow.tsx`, `PayStep.tsx`, `NextAppointment.tsx`, `ClientHomeCard.tsx`, `src/features/public-booking/home.ts`; Test `tests/db/public-home.test.ts`, `tests/unit/pix-step.test.tsx`, `tests/e2e/agendamento-online.spec.ts`

**Interfaces:** consumes `PixCharge`. Produces `PixStep({ pix, when, service, salon, contactPhone, full })` e `NextAppointment.pix: PixCharge | null` (só no estado `paying` por Pix e com prazo aberto; faltando o que já foi pago).

- [ ] Testes: `PixStep` mostra valor, "Horário guardado para você até HH:MM.", copia o código e, sem telefone do salão, troca "Enviar comprovante" pelo texto "Responda com o comprovante a mensagem que mandamos no WhatsApp."; prazo vencido mostra "O prazo acabou. Agende de novo." sem o código. `loadClientHome` devolve `next.pix` na reserva por Pix e null na do Mercado Pago. E2E: serviço, horário, "Sinal agora", tela com o código.
- [ ] `PayStep` recebe `way`: dicas "Pix ou cartão" só no Mercado Pago, "Pix" no Pix; o rodapé "Pagamento seguro pelo Mercado Pago" some no Pix. `canPayFor` usa `service.way`. Cartão da fila usa `service.waitlist`.
- [ ] A tela usa `LinkButton` (vidro e atual). Copiar que falha: `ERROR_MESSAGES.CLIPBOARD`. Commit `feat(link): tela do Pix para o cliente`.

### Task 4: Ações que salvam sozinhas

**Files:** Modify `public-booking/settings.ts`, `public-booking/actions.ts`, `public-booking/slug.ts`, `payments/actions.ts`, `payments/urls.ts`, `api/payments/mercadopago/{connect,callback}/route.ts`, `wallet/core.ts`; Test `tests/db/public-settings-patch.test.ts` (novo), `tests/unit/public-slug.test.ts`

**Interfaces, produces:**
- `updatePublicSettingsAction(patch: { needsOk?; windowDays?; deposit?; payFull?; waitlistOn?; serviceIds?; slug? }): Promise<ActionResult>`: grava só o que veio.
- `turnOnPublicBookingAction(slug: string): Promise<ActionResult>`: endereço e ligar juntos, conferindo o WhatsApp.
- `suggestSlug(name: string): string | null` (puro; corta em 30 sem hífen no fim; curto ou reservado → null) e `freeSlug(name: string): Promise<string | null>` (tenta `-2` a `-9`).
- `savePixKeyAction(key: string): Promise<ActionResult>`: valida com `normalizePixKey`, grava só `pix_key` e põe o modo em `pix_key` pela mesma regra de `setDepositModeAction` (cancela cobranças abertas).
- `setDepositPctAction(pct: number): Promise<ActionResult>` (inteiro de 1 a 100).
- `loadOnlineView(tx, tenantId): Promise<OnlineView>` = `PublicSettings` + `{ suggestedSlug, mpEnabled, account: MpAccountView, acceptCard, inUse: PayWay | null, pixMasked: string | null, deposit: boolean, depositPct: number }`.
- `connect?de=link` guarda cookie `mp_from` (httpOnly, 10 min, mesmo path); a volta vai a `/ajustes/agendamento?mp=ok|erro|cancelado`. Valor diferente de `link` é ignorado; sem ele, `/pagamentos` como hoje.

- [ ] Testes: patch de `needsOk` não mexe em `payFull`, `deposit` nem serviços; dois patches em paralelo gravam os dois; `serviceIds` de outro estabelecimento não muda nada; endereço ocupado → `SLUG_TAKEN`; ligar sem WhatsApp → `WHATSAPP_REQUIRED`; `suggestSlug("Studio da Maria")` = `studio-da-maria`, `suggestSlug("App")` = null; chave Pix inválida → `VALIDATION` e modo intacto; profissional sem permissão → `FORBIDDEN`.
- [ ] Implementar, com `revalidatePath("/ajustes", "layout")` e `/pagamentos`. Commit `feat(ajustes): agendamento online salva sozinho`.

### Task 5: Tela nova e aprovar pedido

**Files:** Move `src/app/s/[slug]/LinkGlass.tsx` → `src/features/public-booking/LinkGlass.tsx` (e imports); Create `src/features/public-booking/online/{OnlineScreen,LinkCard,PayWays,LinkRules,sheets}.tsx`; Modify `src/app/(app)/ajustes/agendamento/{page,loading}.tsx`, `ApproveSheet.tsx`, `src/app/globals.css` (bloco `ao-*`), `features/search/catalog.ts` se a busca citar a folha; Test `tests/unit/online-screen.test.tsx`, `tests/e2e/vidro-agendamento.spec.ts` (com `vidro-vez.ts`; conta em `ADMIN_USER_IDS` do `playwright.config.ts`)

**Interfaces:** consumes `OnlineView` e as ações da Task 4, `setDepositModeAction`, `setAcceptCardAction`, `disconnectMercadoPagoAction`, `togglePublicBookingAction`, `MpGuideSheet` ("Ainda não tenho conta" abre o guia).

- [ ] `page.tsx`: com `glassEnabled(userId)` renderiza `<OnlineScreen view flash />` dentro de `LinkGlassProvider value`; senão `<OnlineCard />`, sem mudança. `?mp=` vira toast uma vez e sai da URL.
- [ ] Testes de componente: só um "Em uso"; conta `revoked` mostra "A conexão caiu. O link não consegue cobrar." com Reconectar e, havendo chave, Meu Pix "Em uso" ("...cobrar" só quando não há chave; com chave, "A conexão caiu. Usando o seu Pix."); sem meio, "Cobrar ao agendar" não aparece; "Eu aprovo" troca o bloco por "Você decide se cobra ao aprovar cada pedido."; `mpEnabled` false esconde o Mercado Pago; erro ao salvar devolve a escolha anterior; sem WhatsApp, botão "Conectar o WhatsApp" (`/ajustes/whatsapp`).
- [ ] Aprovar: com `useGlass()`, visual da prancha; sem ele, o HTML de hoje. Mesmas regras (`payOff`, valor de R$ 0,01 até o preço, `PayoutChip`).
- [ ] E2E celular (375) e computador (1280): ligar com o endereço sugerido, cadastrar Pix e ver "Em uso", escolher Sinal, recarregar e conferir que ficou; sem rolagem lateral. Commit `feat(ajustes): agendamento online em Liquid Glass`.

### Task 6: Documentação e fechamento

- [ ] Atualizar `docs/modulos/agendamento-online.md` e os arquivos `ajustes`, `pagar-adiantado`, `pagina-publica`; `docs/modulos/carteira/sinal.md` (reserva por Pix); guia `src/features/suporte-ia/guia/` da tela.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` e os e2e tocados, uma vez, com a saída em arquivo. `graphify update .` se instalado.
- [ ] Commit `docs: agendamento online em Liquid Glass`.
