# Venda de pacote com link de pagamento (agora ou agendado) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Na gaveta "Vender pacote", a forma "Link" cobra o pacote pelo Mercado Pago via WhatsApp, enviado agora ou num horário agendado; as sessões só liberam quando o pagamento cai.

**Architecture:** Copia o fluxo que já existe para o sinal de agendamento (`payments/scheduled-link.ts`, `link-schedule.ts`, `ScheduledLinkRow`) e o estende para `client_packages`. A venda com link cria o pacote "pendente" (sem `session_grant` nem `payment` no ledger); a cobrança é uma linha `payments_online` com `kind = "package"` ligada ao pacote; o envio agendado é varrido pela mesma fila `send-reminders` (pg-boss, a cada 5 min). Ao pagar, `applyProviderPayment` grava `payment` + `session_grant` e ativa o pacote.

**Tech Stack:** Next.js (server actions), TypeScript, Drizzle + Postgres (SQL de migration escrito à mão), pg-boss worker, Evolution (WhatsApp), Mercado Pago, Vitest (+ testes em Postgres real em `tests/db`).

**Spec:** `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-venda-pacote-variacoes.html`, opção A (telas A1–A4 + "Depois de enviar"), aprovada pelo Fernando em 08/12/2026.

## Global Constraints

- Venda de balcão (Pix/Dinheiro/Cartão) não muda: 0 toque a mais, mesmo texto "Pago agora. As sessões são usadas sozinhas ao agendar."
- Chips da linha "Forma": `Pix | Dinheiro | Cartão | Link`, nessa ordem.
- Com "Link": subtítulo "Ela paga pelo link. As sessões liberam quando cair."; campo "Total a cobrar no link" (pré-preenchido com o preço, editável, rótulo auxiliar "pode mudar"); linha "Quando enviar" com `Agora` (marcado por padrão) e `Agendar`; legenda "Vai pelo WhatsApp para {telefone}. Pix ou cartão, pelo Mercado Pago."; botão "Vender e enviar link".
- Com "Agendar": subtítulo "O link sai sozinho no horário escolhido."; atalhos `Amanhã 9h`, `Na 1ª sessão` (só aparece se a cliente tiver sessão marcada), `Outra data`; resumo "Ter, 09/12 · 09:00" + "toque para mudar"; aviso "Até lá, a venda fica na carteira como \"Link agendado\". Dá para enviar antes ou cancelar."; botão "Vender e agendar link".
- Horário agendado fora do expediente do salão (tabela `working_hours`) é recusado. Mínimo de 15 min de antecedência (`LINK_MIN_LEAD_MS`).
- Carteira, selo agendado: "🕘 Link agendado", linha "R$ 225,00 · sai ter, 09/12 às 09:00 pelo WhatsApp", ações `Enviar agora | Mudar horário | Cancelar`.
- Carteira, selo aguardando (amarelo): "Aguardando pagamento", linha "R$ 225,00 · sessões liberam quando ela pagar", ações `Reenviar link | Cancelar venda`.
- Pago: selo "Ativo", linha "R$ 225,00 pago · 5 de 5 sessões · vence em 90 dias".
- Mensagem ao cliente (texto exato): `Oi, {primeiro nome}! Seu pacote de {nome do pacote em minúsculas} está reservado. Pague {R$ valor} por Pix ou cartão para liberar as sessões:\n{payUrl}`
- "Link" só aparece quando o salão tem Mercado Pago (`tenants.depositMode === "mercadopago"`) e a cliente tem telefone. Sem isso, o chip não é mostrado (YAGNI: sem fallback de Pix do salão nesta entrega).
- Migration nova: `src/db/migrations/0128_package_payment_link.sql`. Aplicar local à vontade; em produção só com OK explícito do Fernando no momento do merge.
- Ao terminar: `graphify update .` e atualizar `docs/modulos/` (carteira e pagamentos), regra do CLAUDE.md do repo.
- Nunca citar o Fernando em textos do produto.

## Review Focus

1. **Pagamento chega depois de "Cancelar venda".** Esperado: o dinheiro não some; vira crédito da cliente (`credit_in`) e o dono recebe push. Teste na Task 5.
2. **"Cancelar" e o varredor disparam ao mesmo tempo.** Esperado: ou o link sai e a venda fica "Aguardando pagamento", ou a venda é cancelada e nada sai; nunca link enviado para venda cancelada. Teste na Task 4 (claim com `for update skip locked` + checagem de `cancelled_at`).
3. **WhatsApp fora do ar no envio agendado.** Esperado: reagenda +5 min (igual ao sinal), selo continua "Link agendado"; outro erro → push ao dono e selo vira "Aguardando pagamento" sem link? Não: volta para agendamento nulo e mostra "Link não saiu" com `Enviar agora`. Teste na Task 4.
4. **"Amanhã 9h" quando amanhã o salão está fechado ou abre depois das 9h.** Esperado: o atalho usa o primeiro dia aberto e o horário de abertura, e o rótulo diz isso ("Qui 10h"). Teste na Task 3.
5. **Valor editado para 0, vazio ou com vírgula.** Esperado: "R$ 0,00" bloqueia o botão; "225,5" vira 22550 centavos. Teste na Task 6.

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `src/db/migrations/0128_package_payment_link.sql` (novo) | colunas do pacote pendente + ligação da cobrança ao pacote |
| `src/db/schema.ts` (mod) | espelhar a migration |
| `src/features/wallet/packages.ts` (mod) | `sellPackage` com `method: "link"`; `activatePaidPackage`; `cancelPendingPackage`; estado de pagamento na lista |
| `src/features/payments/package-link-schedule.ts` (novo) | atalhos e validação de horário pelo expediente |
| `src/features/payments/package-link.ts` (novo) | abrir cobrança do pacote, texto, enviar agora, varredor |
| `src/features/payments/charges.ts` (mod) | `applyProviderPayment` trata `kind = "package"` |
| `src/features/reminders/run.ts` (mod) | chamar o varredor de pacotes |
| `src/features/wallet/actions.ts` (mod) | actions novas e `sellPackageAction` estendida |
| `src/features/wallet/PackageSheets.tsx` (mod) | chip Link, total, "Quando enviar", atalhos |
| `src/features/wallet/ui/PackagePayBadge.tsx` (novo) | selo + ações na carteira |
| `src/features/wallet/ClientWallet.tsx`, `SoldPackages.tsx` (mod) | usar o selo |

---

### Task 1: Migration 0128 e schema

**Files:**
- Create: `src/db/migrations/0128_package_payment_link.sql`
- Modify: `src/db/schema.ts` (`client_packages` ~l.890, `payments_online` ~l.930, tipo do `kind`)
- Test: `tests/db/package-link-schema.test.ts`

**Interfaces:**
- Produces: `clientPackages.awaitingCents: number | null` (não nulo = venda por link ainda não paga), `clientPackages.linkAt: Date | null`, `clientPackages.linkSentAt: Date | null`, `clientPackages.cancelledAt: Date | null`; `paymentsOnline.appointmentId: string | null`, `paymentsOnline.clientPackageId: string | null`; `kind: "deposit" | "balance" | "package"`.

- [ ] **Step 1: Write the failing test** — `// @vitest-environment node`, pula sem `DATABASE_URL`. Casos:
  - `inserts a package charge with client_package_id and null appointment_id` → ok.
  - `rejects a charge with both appointment_id and client_package_id null` → erro de constraint `payments_online_target_chk`.
  - `rejects a charge with both set` → mesmo erro.
  - índice parcial `client_packages_link_due_idx` existe em `pg_indexes`.
- [ ] **Step 2: Run** `pnpm vitest run tests/db/package-link-schema.test.ts` → FAIL (colunas não existem).
- [ ] **Step 3: Write the migration.** `alter table client_packages add column awaiting_cents integer, add column link_at timestamptz, add column link_sent_at timestamptz, add column cancelled_at timestamptz`; `alter table payments_online alter column appointment_id drop not null, add column client_package_id uuid references client_packages(id)`; `check ((appointment_id is null) <> (client_package_id is null))` com nome `payments_online_target_chk`; índice em `payments_online(client_package_id)`; índice parcial `client_packages_link_due_idx on client_packages(link_at) where link_at is not null and cancelled_at is null`. Espelhar em `schema.ts`.
- [ ] **Step 4: Run** `pnpm db:migrate` (banco local `bubbly-local-db:5451`) e o teste → PASS. `pnpm typecheck` → corrigir usos de `appointmentId` que agora pode ser `null` (guard com erro de contexto, sem `!`).
- [ ] **Step 5: Commit** `feat(pacotes): migration 0128 liga cobrança online ao pacote`.

### Task 2: Venda pendente e ativação no núcleo do pacote

**Files:**
- Modify: `src/features/wallet/packages.ts` (`sellPackage` l.183, `SellRefusal` l.175, `clientPackageList` l.278)
- Test: `tests/db/wallet-package-link.test.ts`

**Interfaces:**
- Consumes: colunas da Task 1.
- Produces:
  - `sellPackage(tx, {tenantId, clientId, templateId, method, today, createdBy?, link?: {chargeCents: number; linkAt: Date | null}})` — com `method === "link"` exige `link`; grava `awaitingCents = chargeCents`, `linkAt`; **não** grava `session_grant` nem `payment`. Retorno passa a incluir `clientPackageId: string`.
  - `activatePaidPackage(tx, {clientPackageId, paidCents, method: "pix" | "cartao", paidOn: string, externalId: string}): Promise<"activated" | "already" | "cancelled">` — grava `payment` + `session_grant`, zera `awaitingCents`/`linkAt`, recalcula `expiresOn = paidOn + (expiresOn − soldOn)`.
  - `cancelPendingPackage(tx, clientPackageId): Promise<"cancelled" | "already_paid" | "already">` — `select … for update`; só cancela se `awaitingCents` não nulo.
  - `PackagePayState = "scheduled" | "awaiting" | "paid" | "cancelled"` e `packagePayState(row)`; `clientPackageList` devolve `payState`, `awaitingCents`, `linkAt` e oculta `cancelled`.
- [ ] **Step 1: Write failing tests:** `link sale creates package with no ledger rows and payState "scheduled"` (com `linkAt`) / `"awaiting"` (sem `linkAt` e `linkSentAt` setado); `activatePaidPackage grants sessions once` (segunda chamada → `"already"`, ledger com 1 `session_grant`); `activatePaidPackage on cancelled returns "cancelled" and grants nothing`; `cancelPendingPackage on paid returns "already_paid"`; venda Pix continua igual (regressão: `payment` + `session_grant`).
- [ ] **Step 2: Run** `pnpm vitest run tests/db/wallet-package-link.test.ts` → FAIL.
- [ ] **Step 3: Implement** as funções acima em `packages.ts`.
- [ ] **Step 4: Run** o teste + `tests/db/wallet.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(pacotes): venda por link fica pendente até o pagamento`.

### Task 3: Horários do link de pacote

**Files:**
- Create: `src/features/payments/package-link-schedule.ts`
- Test: `tests/unit/package-link-schedule.test.ts`, `tests/db/first-booked.test.ts`

**Interfaces:**
- Consumes: `Day`, `weekdayOf`, `dayBreak` de `@/features/hours/slots`; `getHours` de `@/features/hours/core`; `LINK_MIN_LEAD_MS`, `linkWhenLabel` de `./link-schedule`; `addDays`, `toInstant`, `todayStr` de `@/lib/dates`.
- Produces:
  - `type LinkShortcut = {key: "tomorrow" | "first_session"; date: string; time: string; label: string}`
  - `packageLinkShortcuts(hours: Day[], today: string, firstSession: string | null): LinkShortcut[]` — "tomorrow": primeiro dia aberto a partir de amanhã, às 09:00 se 09:00 está no expediente desse dia, senão na abertura; rótulo `"Amanhã 9h"` só no caso padrão, senão `"{Qui} {10h}"`. "first_session": data da sessão, na abertura do dia; omitido se `firstSession` nulo.
  - `checkPackageLinkAt(hours: Day[], date: string, time: string, nowMs: number): Date | "closed" | "too_soon" | "invalid"`.
  - `firstBookedDate(tx, clientId: string, now: Date): Promise<string | null>` — menor `starts_at > now` da cliente com status vivo (mesmo filtro de status usado em `dashboard/rules.ts upcoming`).
- [ ] **Step 1: Write failing tests** (unit, horário fixo de BRT): seg–sáb 09–19 → `[{key:"tomorrow", time:"09:00", label:"Amanhã 9h"}]`; amanhã domingo fechado → data de segunda e rótulo `"Seg 9h"`; abertura 10:00 → `time:"10:00"`, rótulo `"Amanhã 10h"`; `firstSession` presente → segundo atalho `label:"Na 1ª sessão"`; `checkPackageLinkAt` às 22:00 → `"closed"`; daqui a 5 min → `"too_soon"`; `"2026-02-30"` → `"invalid"`; dentro do intervalo de almoço (`dayBreak`) → `"closed"`. DB: `firstBookedDate` ignora cancelados e passados.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(pacotes): atalhos e validação do horário do link`.

### Task 4: Cobrança, envio e varredor do link de pacote

**Files:**
- Create: `src/features/payments/package-link.ts`
- Modify: `src/features/reminders/run.ts:64`
- Test: `tests/db/package-link.test.ts` (mocks iguais a `tests/db/deposit-link.test.ts`)

**Interfaces:**
- Consumes: Task 2; `sendDirect`, `messagingForInstance`, `recordMessage`, `payLinkUrl`, o padrão de `claimSend`/`rescheduleDepositLink` de `scheduled-link.ts`.
- Produces:
  - `openPackageCharge(tx, clientPackageId: string, now?: Date): Promise<OpenCharge | null>` — como `openCharge`, `kind:"package"`, valor = `awaitingCents`; reaproveita cobrança `open` não expirada.
  - `packageLinkText(p: {firstName: string; packageName: string; cents: number}, payUrl: string): string` — texto exato das Global Constraints.
  - `type PackageLinkOutcome = "sent" | "not_pending" | "no_phone" | "no_mercadopago" | "whatsapp_unavailable" | "send_failed"`
  - `sendPackageLinkNow(tenantId: string, clientPackageId: string, now?: Date): Promise<PackageLinkOutcome>` — trava 60 s em `link_sent_at`, abre cobrança e envia na mesma transação (falha de envio desfaz o token), zera `link_at`, grava `link_sent_at`, registra mensagem.
  - `sendDuePackageLinks(tenantId: string, now?: Date, push?: PushFn): Promise<number>` — `update client_packages set link_at = null where link_at <= now and cancelled_at is null and awaiting_cents is not null … for update skip locked returning id`; `whatsapp_unavailable` → `link_at = now + 5 min`; outro erro → push ao dono "O link do pacote de {cliente} não saiu" e deixa `link_at` nulo (carteira mostra "Aguardando pagamento" com "Reenviar link").
- [ ] **Step 1: Write failing tests:** texto exato com "Ana" / "pacote de 5 escovas" / "R$ 225,00"; `sendPackageLinkNow` envia 1 mensagem e grava `link_sent_at`; segunda chamada dentro de 60 s não envia; falha do WhatsApp não deixa cobrança nova; varredor envia só vencidos; varredor ignora pacote com `cancelled_at`; cancelamento concorrente (abrir transação que trava a linha, rodar varredor) → nada enviado; `whatsapp_unavailable` reagenda +5 min.
- [ ] **Step 2: Run** `pnpm vitest run tests/db/package-link.test.ts` → FAIL.
- [ ] **Step 3: Implement** e chamar `sendDuePackageLinks` em `run.ts` logo após `sendDueDepositLinks`.
- [ ] **Step 4: Run** → PASS; rodar também `tests/db/deposit-link.test.ts` (regressão).
- [ ] **Step 5: Commit** `feat(pacotes): link de pagamento do pacote, agora ou agendado`.

### Task 5: Pagamento do pacote confirma e libera sessões

**Files:**
- Modify: `src/features/payments/charges.ts` (`applyProviderPayment` l.230)
- Test: `tests/db/payments-package.test.ts`

**Interfaces:**
- Consumes: `activatePaidPackage` (Task 2).
- Produces: ramo `kind === "package"` em `applyProviderPayment`: valor igual → `activatePaidPackage` e cobrança `paid`; resultado `"cancelled"` → grava `payment` + `credit_in` do mesmo valor na carteira da cliente, push ao dono "Ana pagou um pacote cancelado; o valor virou crédito"; valor diferente → status `mismatch` (comportamento atual).
- [ ] **Step 1: Write failing tests:** pago → pacote `payState "paid"`, 5 sessões, `expiresOn` contado da data do pagamento; webhook repetido → sem duplicar; pago após cancelamento → `credit_in` 22500 e nenhuma sessão.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** o teste + `payments-flow.test.ts` + `payments-charges.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(pacotes): pagamento do link ativa o pacote`.

### Task 6: Server actions

**Files:**
- Modify: `src/features/wallet/actions.ts` (`sellPackageAction` l.245, `REFUSAL` l.276)
- Test: `tests/db/wallet-package-link-actions.test.ts`, `tests/unit/parse-cents.test.ts` (se o parser ainda não existir em `@/lib`; procurar antes um parser de moeda BR e reusar)

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces (todas com `writableOrReadOnly` + `withTenant` + `lockTenant`, revalidando `/financeiro`, `/clientes`, `/planos`):
  - `sellPackageAction({clientId, templateId, method: "pix" | "dinheiro" | "cartao" | "link" | null, chargeCents?: number, linkDate?: string, linkTime?: string})` — com `"link"`: `chargeCents` inteiro > 0; sem `linkDate` → vende e chama `sendPackageLinkNow` depois do commit; com data → `checkPackageLinkAt` e mensagens `"closed"` → "Esse horário está fora do expediente do salão.", `"too_soon"` → "Escolha um horário daqui a pelo menos 15 minutos.".
  - `sendPackageLinkNowAction(clientPackageId)`, `setPackageLinkAtAction(clientPackageId, date, time)`, `cancelPackageSaleAction(clientPackageId)`, `resendPackageLinkAction(clientPackageId)`, `packageLinkShortcutsAction(clientId): LinkShortcut[]`.
- [ ] **Step 1: Write failing tests:** venda com link agora → 1 mensagem enviada e retorno ok; com data fora do expediente → erro com o texto acima e **nenhum** pacote criado; `"225,5"` → 22550 no parser; `"0"` rejeitado; cancelar pacote pago → erro "Esse pacote já foi pago.".
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(pacotes): actions de venda por link e agendamento`.

### Task 7: Gaveta "Vender pacote" e selo na carteira

**Files:**
- Modify: `src/features/wallet/PackageSheets.tsx` (`SellPackageSheet` l.839, chips l.996-1011, `sell()` l.891)
- Create: `src/features/wallet/ui/PackagePayBadge.tsx` (base: `payments/ui/ScheduledLinkRow.tsx`)
- Modify: `src/features/wallet/ClientWallet.tsx` (`ClientPackages` l.225), `src/features/wallet/SoldPackages.tsx`
- Test: `tests/unit/sell-package-link.test.tsx`, `tests/unit/package-pay-badge.test.tsx`

**Interfaces:**
- Consumes: actions da Task 6; `payState`/`awaitingCents`/`linkAt` da Task 2.
- Produces: `PackagePayBadge({pkg: {id, payState, awaitingCents, linkAt, priceCents, left, sessionsTotal, expiresOn}, clientFirstName, onChanged})`.
- [ ] **Step 1: Write failing tests:** chip "Link" ausente sem Mercado Pago ou sem telefone; tocar "Link" mostra "Total a cobrar no link" com o preço e botão "Vender e enviar link"; tocar "Agendar" mostra atalhos e troca o botão para "Vender e agendar link"; "Na 1ª sessão" ausente quando o atalho não vem; Pix sem nenhuma mudança visível (snapshot de texto da A1); badge mostra os três estados com os textos e ações exatos das Global Constraints.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** seguindo as skills `webcode-*` (tokens, sem `dark:`, foco visível) e os componentes já usados na gaveta. "Outra data" e "Mudar horário" abrem os mesmos inputs de data/hora do `ScheduledLinkRow`. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(pacotes): chip Link, agendamento e selo na carteira`.

### Task 9: Vender pacote no passo "Qual serviço?" do agendamento

Spec: `docs/superpowers/arquivo/specs/2026-12-09-vender-pacote-no-agendar-design.md` (aprovado 09/12). Executar depois da Task 7 e antes da Task 8.

**Files:**
- Create: `src/features/wallet/offer-pick.ts` (puro)
- Modify: `src/features/wallet/PackageSheets.tsx` (`SellPackageSheet` l.839: prop nova), `src/features/appointments/BookingSteps.tsx` (passo "Qual serviço?", cartão l.~930-1000; carga junto de `loadRunningPromotions` l.~186)
- Test: `tests/unit/offer-pick.test.ts`, `tests/unit/booking-package-offer.test.tsx`

**Interfaces:**
- Consumes: `loadPackageTemplates()` (`wallet/actions.ts`; filtrar `status === "running"` como a folha faz), `TemplateView` (`wallet/views.ts`: `service_ids`, `saveCents`, `sessions_total`, `pricedCents`, `name`), `loadClientPackages` e o `onSold` já usado no "Tudo certo?"; folha com link da Task 7.
- Produces: `offerForService(templates: TemplateView[], serviceId: string): TemplateView | null` (só `status === "running"` que cobre o serviço; vários → maior `saveCents / sessions_total`, empate → menor `pricedCents`); `SellPackageSheet` ganha `templateId?: string` (pré-seleciona o pacote; a lista continua visível para trocar).

- Produces (opção A do usuário, 09/12 — horário segura a 1ª sessão de pacote ainda não pago): `chooseSession`/`packages.pickSession` passam a aceitar pacote pendente (`awaitingCents` não nulo, `cancelledAt` nulo) contando as sessões por `sessions_total − reserve + return` enquanto não houver `session_grant`; o atendimento grava `session_reserve` normalmente. `cancelPendingPackage` (Task 2) passa a devolver essas sessões (`session_return`) e soltar `appointments.client_package_id`, voltando o atendimento a cobrança normal (preço cheio do serviço). Cartão do horário com pacote pendente: selo "Pelo pacote X · aguardando pagamento".
- Teste de banco extra: `tests/db/wallet-package-pending-session.test.ts`: `booking reserves a session of a pending link package`; `activatePaidPackage after a reserve leaves sessions_total − 1`; `cancelPendingPackage returns the session and detaches the appointment`.

- [ ] **Step 1: Write failing tests.** `offer-pick.test.ts`: `returns null when no running template covers the service`; `ignores paused/scheduled/sold_out templates`; `picks the best saving per session among two covering templates`. `booking-package-offer.test.tsx` (mesmo padrão de render dos testes de `tests/unit` com componentes): sem cliente escolhida → nenhum texto "Pacote à venda"; com cliente e template valendo que cobre "Escova" → cartão mostra "Pacote à venda · {nome} · {N} sessões · {R$}"; cliente com pacote ativo do serviço → mostra "Pacote ativo" e não "Pacote à venda"; tocar no selo abre a folha com o pacote marcado.
- [ ] **Step 2: Run** `pnpm vitest run tests/unit/offer-pick.test.ts tests/unit/booking-package-offer.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** `offer-pick.ts` puro. No `BookingSteps`, carregar os templates uma vez ao abrir (não depende da cliente) e mostrar o selo só com cliente escolhida e sem pacote ativo do serviço. Selo = botão discreto (ícone `ticket`, `btn-tint`, texto pequeno, min-h-11) abrindo `SellPackageSheet nested clientId clientName templateId onSold` (mesmo `onSold` do "Tudo certo?", que recarrega `loadClientPackages`). Promoção some quando há pacote (regra atual). Skills `webcode-*`: tokens, sem `dark:`, foco visível, leveza (um selo por serviço).
- [ ] **Step 4: Run** os testes do Step 2 + `pnpm typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(agenda): vender pacote no passo Qual serviço`.

### Task 8: Verificação ponta a ponta e documentação

- [ ] `pnpm typecheck && pnpm lint && pnpm test` → tudo verde (colar saída no PR).
- [ ] App local (banco Docker `bubbly-local-db:5451`, porta 3000): vender pacote com Link agora, com "Amanhã 9h" e com "Outra data" fora do expediente; ver selos na ficha; "Enviar agora", "Mudar horário", "Cancelar"; simular webhook pago (mesmo helper de `payments-flow.test.ts`) e ver "Ativo". Screenshots no PR.
- [ ] Atualizar `docs/modulos/` (carteira e pagamentos) e rodar `graphify update .`.
- [ ] Commit `docs(pacotes): venda por link no mapa de módulos`; push e PR em rascunho. Aplicar a 0128 em produção só com OK explícito do Fernando no merge.
