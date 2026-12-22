# Planos no site e cobrança do assinante · Plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Cada task começa lendo `AGENTS.md` e a ficha do módulo (`docs/modulos/README.md`).

**Goal:** mostrar no site os planos aprovados (Bolha no salão, Topete na /barbearia) e deixar pronta, **desligada por chave**, a assinatura do Individual pelo Mercado Pago na conta da WEB CODE.

**Architecture:** módulo novo `src/features/billing/`, espelhando `features/payments/` (porta + adaptador MP, webhook com assinatura, worker de conferência). Preços vêm de um `plans.json` que alimenta o app e, por um script, o HTML estático do site. Estado da assinatura em 3 tabelas novas; escrita pela conexão do dono do banco (webhook, worker, actions), leitura do estabelecimento por RLS. Seção `/ajustes/plano` escondida com `BILLING_ENABLED` desligado.

**Tech Stack:** Next.js 16 (server actions), Drizzle + Postgres (RLS), pg-boss, Mercado Pago `/preapproval` e `/authorized_payments`, Vitest, Playwright, HTML estático (Caddy).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-planos-cobranca-assinante-design.md`. Prancha aprovada: `/mnt/project-files/planos-site/prancha-planos.html` (PC: `Projetos\bubbly\prancha-planos.html`) e os 3 prints na mesma pasta. A UI segue a prancha.

## Global Constraints

- Dinheiro sempre em **centavos inteiros**; nunca float. Preços só em `plans.json` (nada de "39,90" fora dele, exceto texto gerado pelo script do site).
- Valor cobrado vem do servidor (`plans.json`), nunca do navegador. Moeda `BRL`.
- Cartão só na página do Mercado Pago (SAQ A). Nunca logar e-mail, payload ou token; erros com `errCode(e)` de `lib/log.ts`.
- Segredos só em variáveis de ambiente: `MP_BILLING_ACCESS_TOKEN`, `MP_BILLING_WEBHOOK_SECRET`, `BILLING_ENABLED`, `BILLING_COURTESY_EMAILS`. A thread nunca digita segredo. **Nenhum e-mail real no repositório (é público).**
- Chave desligada (padrão, ausente = desligada): item "Plano" não aparece, actions respondem indisponível, webhook responde 200 sem processar, job do worker não roda. Nada muda para quem usa hoje.
- Sem bloqueio de acesso por plano, sem teste grátis, sem Empresa/Agenda automática comprável (só aparecem "em breve" no site).
- UX do projeto: ação em sheet/diálogo (nunca página nova para ação), texto neutro ("o cliente"), termo "estabelecimento", fonte ≥ 16 px em campos, visual leve; loading, erro e sucesso sempre visíveis.
- Migration: conferir o próximo número livre na hora (`ls src/db/migrations` + PRs abertos; 0092–0094 estão reservadas ao admin repaginado, provável **0095**). Só objetos novos.
- Testes de banco só em Postgres local `_test` (`tests/db-guard.ts`); nunca usar o `.env.local` (aponta para produção).
- Commits terminam com as duas linhas de atribuição do ambiente. Branch: `claude/project-thread-ekx17b`. O PC não alcança o registro npm nem o GitHub pela VM: rodar `pnpm`, testes e git por sessão de Remote Control no PC.
- Não repetir a suíte inteira a cada ajuste: rodar só o arquivo que falhou; suíte completa só no fim.

## Review Focus

1. **Duplo clique em "Assinar" ou duas abas:** só uma linha `pending` e uma preapproval criada (teste na Task 7).
2. **Aviso do MP com valor, moeda ou `external_reference` diferentes do nosso:** ignorado, nada é ativado (Task 5).
3. **Avisos fora de ordem** (`cancelled` chegando antes de `authorized`, aviso repetido): vale o estado lido na API, sem duplicar pagamento (Task 4).
4. **Cancelar direto no painel do MP:** o worker espelha `canceled` sem ação no app (Task 6).
5. **Cortesia com e-mail em maiúsculas ou espaços na variável:** reconhecida do mesmo jeito (Task 1).

---

### Task 1: Preços e chaves

**Files:**
- Create: `src/features/billing/plans.json`, `src/features/billing/plans.ts`, `src/features/billing/flags.ts`
- Test: `tests/unit/billing-plans.test.ts`

**Interfaces:**
- Produces (`plans.ts`): `type BillingInterval = "month" | "year"`; `type PlanId = "individual" | "empresa_2_3" | "empresa_4_6" | "empresa_7_10"`; `type Plan = { id: PlanId; kind: "individual" | "empresa"; name: string; monthCents: number; yearCents: number; available: boolean }`; `PLANS: readonly Plan[]`; `type AutoAgenda = { monthCents: number; yearCents: number }`; `autoAgendaFor(planId: PlanId): AutoAgenda` (Individual 3990; Empresa por faixa 8490/17990/30490; anual 10×); cada plano tem `available` (site mostra "em breve" quando false) e `sellable` (o app deixa assinar); `AUTO_AGENDA_AVAILABLE: boolean`; `PACKS`; `EXTRA_PROFESSIONAL_CENTS`; `LAUNCH_FREE: boolean`; `getPlan(id: string): Plan | null`; `priceCents(plan: Plan, interval: BillingInterval): number`; `monthlyEquivalentCents(plan: Plan, interval: BillingInterval): number` (anual ÷ 12, arredondado).
- Produces (`flags.ts`): `billingEnabled(env?): boolean` (só `"true"`); `isCourtesyEmail(email: string, env?): boolean`.

- [ ] **Step 1: Test** `plans.json` tem os valores da spec em centavos (DECISÃO 07/12, substitui os valores de 04/12: individual 3990/39900; empresa_2_3 12990/129900; empresa_4_6 21990/219900; empresa_7_10 35990/359900; profissional extra acima de 10: 3490; Agenda automática individual 3990/39900 e Empresa POR FAIXA 8490/84900, 17990/179900, 30490/304900; anual = 10 × mensal em tudo, inclusive a Agenda automática; franquia 400 msgs por vaga; teto da IA 70 conversas por vaga com 5 msgs por conversa; custo de msg R$0,045; margem mínima 40% no uso máximo), DECISÃO 07/12 09h51: **todos os planos e a Agenda automática com `sellable: true`** (Empresa e IA já cobráveis no app); `available: true` em todos (decisão 10h07: vitrine do site já vende Empresa e Agenda automática), `LAUNCH_FREE` true, anual = 10 × mensal em todos os itens, `monthlyEquivalentCents(individual,"year") === 3325`.
- [ ] **Step 2: Test** `isCourtesyEmail`: lista `" A@x.com, b@y.com "` reconhece `"a@X.COM"`; variável ausente ou vazia = `false`; `billingEnabled({})` false, `{BILLING_ENABLED:"true"}` true, `"1"` false.
- [ ] **Step 3: Run** `pnpm vitest run tests/unit/billing-plans.test.ts` → FAIL.
- [ ] **Step 4: Implement** os três arquivos. `plans.json` com textos curtos de cada plano (nome, "para quem atende sozinho"). `formatBRL` já existe em `src/lib/dates.ts` (reusar, não recriar).
- [ ] **Step 5: Run** o mesmo teste → PASS. **Commit** `feat(billing): preços em plans.json e chaves de cobrança`.

---

### Task 2: Tabelas

**Files:**
- Create: `src/db/migrations/<N>_billing.sql` (N = próximo livre, ver Global Constraints)
- Modify: `src/db/schema.ts` (junto de `paymentAccounts`/`paymentEvents`)
- Test: `tests/db/billing-schema.test.ts`

**Interfaces:**
- Produces (Drizzle): `billingSubscriptions`, `billingPayments`, `billingEvents` com as colunas do §7.3 da spec (ids uuid, valores em centavos, `status` com CHECK: subscriptions `pending|active|past_due|canceled|expired`; `interval` `month|year`; `replaces_id` uuid nulo referenciando a própria tabela; `mp_preapproval_id` único e nulo até criar; `billing_events.id` text). Índices parciais: no máximo uma linha `active`/`past_due` por `tenant_id` e no máximo uma `pending` por `tenant_id`.
- Segurança: `ENABLE` (sem `FORCE`) RLS com policy `tenant_isolation` só de **SELECT** para `app_user` (`GRANT SELECT`); a escrita é do dono do banco (webhook, worker, actions via `getDb()`, mesmo padrão de `features/admin/usage.ts`). Cabeçalho da migration com rollback (`DROP TABLE ...`).

- [ ] **Step 1: Test** (Postgres real, padrão `tests/db/deposit-notice.test.ts`): estabelecimento A não lê assinatura de B como `app_user`; `app_user` não consegue INSERT/UPDATE; segunda `pending` do mesmo `tenant_id` viola o índice; `active` + `pending` do mesmo estabelecimento convivem (troca para anual); `billing_events` repetido com mesmo `id` viola a chave.
- [ ] **Step 2: Run** `pnpm vitest run tests/db/billing-schema.test.ts` → FAIL.
- [ ] **Step 3: Write** a migration e as tabelas no `schema.ts`; `pnpm db:migrate` no banco `_test`.
- [ ] **Step 4: Run** → PASS. **Commit** `feat(billing): tabelas de assinatura, pagamentos e eventos`.

---

### Task 3: Porta e adaptador do Mercado Pago

**Files:**
- Create: `src/features/billing/gateway.ts`, `src/features/billing/mercadopago-billing.ts`
- Test: `tests/unit/billing-mercadopago.test.ts`

**Interfaces:**
- Produces (`gateway.ts`): `type MpPreapproval = { id: string; status: "pending" | "authorized" | "paused" | "cancelled"; externalReference: string | null; amountCents: number; currency: string; interval: BillingInterval; nextPaymentAt: Date | null; initPoint?: string }`; `type MpAuthorizedPayment = { id: string; preapprovalId: string; status: string; paymentStatus: "approved" | "pending" | "rejected" | "refunded" | "charged_back" | "cancelled"; statusDetail?: string; paymentId: string | null; amountCents: number; paidAt: Date | null }`; `interface BillingGateway { createPreapproval(i: { subscriptionId: string; reason: string; payerEmail: string; amountCents: number; interval: BillingInterval; backUrl: string; startAt?: Date }): Promise<{ id: string; initPoint: string }>; getPreapproval(id: string): Promise<MpPreapproval>; getAuthorizedPayment(id: string): Promise<MpAuthorizedPayment>; cancelPreapproval(id: string): Promise<void> }`. Reusa `MpApiError`/`MpAuthError` de `features/payments/gateway.ts`.
- Produces (`mercadopago-billing.ts`): `createMercadoPagoBilling(env?: Env, fetchImpl?: typeof fetch): BillingGateway`, token de `MP_BILLING_ACCESS_TOKEN`.

- [ ] **Step 1: Test** com `fetch` falso: `createPreapproval` faz `POST /preapproval` com `status:"pending"`, `external_reference` = `subscriptionId`, `payer_email`, `auto_recurring` (`frequency` 1 mês ou 12 meses, `transaction_amount` em reais com 2 casas, `currency_id:"BRL"`, `start_date` só quando `startAt`), `back_url`, header `X-Idempotency-Key` = `subscriptionId`, e devolve `init_point`; `getPreapproval` converte reais em centavos e `next_payment_date` em `Date`; id fora de `[A-Za-z0-9-]{1,64}` é recusado antes de montar a URL; 401/403 → `MpAuthError`, outros → `MpApiError` sem corpo.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Conferir os campos exatos na doc do MP na hora (`/preapproval`, `/authorized_payments/{id}`; link usado no design) e seguir o estilo de `payments/mercadopago.ts` (leitura campo a campo, `eslint-disable` do `any` só na leitura).
- [ ] **Step 4: Run** → PASS. **Commit** `feat(billing): adaptador do Mercado Pago para assinaturas`.

---

### Task 4: Regras e transições de estado

**Files:**
- Create: `src/features/billing/rules.ts`, `src/features/billing/apply.ts`
- Test: `tests/unit/billing-rules.test.ts`, `tests/db/billing-apply.test.ts`

**Interfaces:**
- Consumes: `MpPreapproval`, `MpAuthorizedPayment`, `getPlan`, `priceCents`, tabelas da Task 2.
- Produces (`rules.ts`): `type SubStatus = "pending" | "active" | "past_due" | "canceled" | "expired"`; `mapPreapprovalStatus(mp: MpPreapproval["status"], current: SubStatus): SubStatus` (`authorized`→`active`, `paused`→`past_due`, `cancelled`→`canceled`, `pending`→mantém `pending`; `canceled`/`expired` nunca voltam); `matchesPlan(sub: { id: string; planId: string; interval: BillingInterval }, mp: { externalReference: string | null; amountCents: number; currency: string; interval: BillingInterval }): boolean` (id, valor do `plans.json`, `BRL` e intervalo iguais).
- Produces (`apply.ts`): `type Applied = "activated" | "past_due" | "canceled" | "unchanged" | "ignored"`; `applyPreapproval(db: Db, mp: MpPreapproval, now: Date): Promise<{ applied: Applied; tenantId?: string; cancelOldMpId?: string }>`; `applyAuthorizedPayment(db: Db, ap: MpAuthorizedPayment, mpSubscriptionId: string, now: Date): Promise<{ applied: Applied; tenantId?: string }>`. `Db` = o tipo de `getDb()`.

- [ ] **Step 1: Test unitário** de `rules.ts` (tabela de status; `matchesPlan` falso com valor diferente, moeda `USD`, intervalo trocado, referência de outra linha).
- [ ] **Step 2: Test de banco** de `apply.ts`: `authorized` ativa a `pending` e grava `next_payment_at`/`current_period_end`; mesmo aviso aplicado duas vezes não muda nada nem duplica `billing_payments` (`mp_payment_id` único); **`cancelled` aplicado antes de `authorized`** deixa `canceled` e `authorized` depois não reativa; pagamento `rejected` → `past_due`, depois `approved` → `active`; `refunded`/`charged_back` marca o pagamento e põe `past_due`; preapproval de linha com `replaces_id` autorizada devolve `cancelOldMpId` e a antiga fica `canceled` na mesma transação; valor/`external_reference` diferente → `ignored` e nada muda.
- [ ] **Step 3: Run** os dois arquivos → FAIL.
- [ ] **Step 4: Implement.** Sempre decidir pelo objeto lido na API, não pela ordem de chegada; tudo em uma transação por assinatura; a chamada de cancelar o antigo no MP **não** acontece aqui (quem chama faz depois do commit).
- [ ] **Step 5: Run** → PASS. **Commit** `feat(billing): regras e transições da assinatura`.

---

### Task 5: Webhook

**Files:**
- Create: `src/features/billing/webhook.ts`, `src/app/api/billing/mercadopago/route.ts`
- Test: `tests/db/billing-webhook.test.ts`

**Interfaces:**
- Consumes: `verifyMpSignature` (`features/payments/signature.ts`, reuso), `BillingGateway`, `applyPreapproval`, `applyAuthorizedPayment`, `billingEnabled`.
- Produces: `handleBillingWebhook(req: Request, gw: BillingGateway, env?: Env, now?: Date): Promise<{ status: number; result?: string }>`; a rota `POST` é fina e idêntica em forma a `api/payments/mercadopago/route.ts` (500 só em erro inesperado, para o MP repetir). A rota `/api/billing/mercadopago` fica fora do proxy de login (o matcher já exclui `/api`).

- [ ] **Step 1: Test** (gateway falso, assinatura gerada com o mesmo HMAC do teste existente de `signature`): assinatura inválida → 401; chave desligada → 200 `disabled` sem tocar no banco; aviso repetido (`x-request-id` igual, id do evento = `billing:<tópico>:<x-request-id>`) → `duplicate`; tópico `subscription_preapproval` ativa a assinatura relendo na API; **valor diferente do plano, moeda errada ou `external_reference` desconhecido → 200 `ignored`, linha segue `pending`**; `subscription_authorized_payment` grava o pagamento; tópico `payment` → ignorado; depois de ativar com `replaces_id`, o gateway recebe `cancelPreapproval(antigo)`; se `MP_BILLING_COLLECTOR_ID` estiver definido e o recebedor lido for outro → ignorado.
- [ ] **Step 2: Run** `pnpm vitest run tests/db/billing-webhook.test.ts` → FAIL.
- [ ] **Step 3: Implement** seguindo o desenho de `payments/webhook.ts` (confere assinatura, grava o evento, nunca confia no corpo, marca `processed_at`); responde rápido; push de "cobrança recusada" é chamado aqui depois do commit (Task 8 fornece `notifyBillingPastDue`; até lá, no-op injetável).
- [ ] **Step 4: Run** → PASS. **Commit** `feat(billing): webhook de assinaturas do Mercado Pago`.

---

### Task 6: Conferência pelo worker

**Files:**
- Create: `src/features/billing/sync-run.ts`
- Modify: `src/worker/index.ts` (fila `billing-sync` a cada 15 min, só com `billingEnabled()`, mesmo formato do bloco de `PAYMENTS_QUEUE`)
- Test: `tests/db/billing-sync.test.ts`

**Interfaces:**
- Produces: `runBillingSync(gw: BillingGateway, now?: Date): Promise<{ checked: number; changed: number; expired: number; failed: number }>`.

- [ ] **Step 1: Test** (gateway falso): `pending` com mais de 2 min e preapproval `authorized` na API vira `active`; **assinatura `active` cancelada direto no painel do MP (`cancelled` na API) vira `canceled`**; `pending` sem pagar há mais de 24 h vira `expired`; falha da API em uma linha não impede as outras (`failed` conta); `active` com `next_payment_at` vencido relê a API (aviso perdido).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** reaproveitando `applyPreapproval`; limite de 200 linhas por rodada como em `payments/sync-run.ts`.
- [ ] **Step 4: Run** → PASS. **Commit** `feat(billing): conferência periódica das assinaturas no worker`.

---

### Task 7: Ações do estabelecimento

**Files:**
- Create: `src/features/billing/view.ts`, `src/features/billing/actions.ts`
- Modify: `src/lib/errors.ts` (códigos `BILLING_UNAVAILABLE`, `BILLING_COURTESY`, `BILLING_ALREADY_ACTIVE`, `BILLING_PLAN_UNAVAILABLE`, `BILLING_SEATS_EXCEED` com texto em português, sem código técnico do MP)
- Test: `tests/db/billing-actions.test.ts`

**Interfaces:**
- Produces (`view.ts`): `type PlanView = { state: "off" | "courtesy" | "none" | "pending" | "active" | "past_due" | "canceled"; planId: PlanId | null; interval: BillingInterval | null; amountCents: number | null; nextPaymentAt: string | null; cancelAtPeriodEnd: boolean; defaultPayerEmail: string }`; `loadPlanView(tenantId: string, userEmail: string, env?: Env): Promise<PlanView>` (`off` com chave desligada; `courtesy` se `isCourtesyEmail` de qualquer membro do estabelecimento).
- Produces (`actions.ts`, `"use server"`): `startSubscriptionAction(input: { planId: unknown; interval: unknown; autoAgenda: unknown; payerEmail: unknown }): Promise<ActionResult<{ url: string }>>`; `changePlanAction(input: { planId: unknown; interval: unknown; autoAgenda: unknown }): Promise<ActionResult<{ url?: string }>>` (subir faixa ou ligar IA: atualiza `transaction_amount` da preapproval via `PUT /preapproval/{id}` e vale na hora; descer ou desligar: grava `pending_change` aplicado na próxima cobrança; trocar mensal↔anual segue `switchToYearly`); `cancelSubscriptionAction(): Promise<ActionResult>`; `switchToYearlyAction(): Promise<ActionResult<{ url: string }>>`; `syncMySubscriptionAction(): Promise<ActionResult<PlanView>>` (se `pending`, relê a preapproval na API e aplica, para confirmar na volta do MP sem esperar o aviso). Gateway injetável por parâmetro opcional nas funções internas (as actions usam `createMercadoPagoBilling()`).

- [ ] **Step 1: Test** (gateway falso): chave desligada → `BILLING_UNAVAILABLE` e nada gravado; cortesia → `BILLING_COURTESY`; plano com `sellable: false` → `BILLING_PLAN_UNAVAILABLE`; `empresa_2_3` com Agenda automática mensal grava `amount_cents` 21480 (12990 + 8490) e anual 214800; Individual com Agenda automática 7980; faixa menor que a equipe ativa → `BILLING_SEATS_EXCEED` (texto: "Sua equipe tem N pessoas. Escolha a faixa de N ou mais."); e-mail inválido → `VALIDATION`; início válido grava linha `pending` com valor vindo de `plans.json` (ignora qualquer valor do input), cria a preapproval com `external_reference` = id da linha e devolve a URL; **dois cliques seguidos: uma única linha `pending` e uma única chamada ao gateway (reuso da linha e do `init_point` existentes)**; já `active` → `BILLING_ALREADY_ACTIVE`; cancelar chama `cancelPreapproval`, marca `cancel_at_period_end` e `canceled_at`, nada é apagado; `switchToYearly` cria linha anual `pending` com `replaces_id` e `startAt` = `current_period_end`; limite de 5 inícios por hora por estabelecimento (`RATE_LIMITED`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** `requireTenant()` primeiro; escrever pela conexão do dono (`getDb()`); `back_url` = `https://app.bubbly.app.br/ajustes/plano?voltou=1` montada de `BETTER_AUTH_URL`, nunca do request; `revalidatePath("/ajustes/plano")` e `"/ajustes"`.
- [ ] **Step 4: Run** → PASS. **Commit** `feat(billing): ações de assinar, cancelar e trocar para anual`.

---

### Task 8: Seção Plano no app

**Files:**
- Modify: `src/features/settings/sections.ts` (chave `plano`: `{ href: "/ajustes/plano", title: "Plano", icon: "star" ou o ícone existente mais próximo, tint: "lavender" }`), `src/features/settings/summary.tsx` (linha só quando `billingEnabled()`, status "Cortesia" / "Individual · Ativo" / "Escolher plano")
- Create: `src/app/(app)/ajustes/plano/page.tsx`, `src/app/(app)/ajustes/plano/loading.tsx`, `src/features/billing/ui/PlanCard.tsx`, `PlanSheet.tsx` (escolher e assinar), `CancelPlanSheet.tsx`, `PlanConfirming.tsx` (client; chama `syncMySubscriptionAction` a cada 4 s por até 60 s quando `?voltou=1`), `src/features/billing/notify.ts` (`notifyBillingPastDue(tenantId: string): Promise<void>`, push ao responsável, nunca lança, mesmo padrão de `payments/notify.ts`)
- Modify: `src/features/billing/webhook.ts` e `sync-run.ts` para chamar `notifyBillingPastDue` quando `applied === "past_due"`
- Test: `tests/unit/billing-plan-ui.test.tsx`, `tests/e2e/plano.spec.ts`

**Interfaces:**
- Consumes: `loadPlanView`, as actions da Task 7, `AdaptiveSheet`/`sheetClass`, `PageShell`, `StatusBadge`.
- Produces: página que acessa `notFound()` quando `state === "off"`.

- [ ] **Step 1: Test unitário** dos 6 estados do cartão como na prancha (cortesia "Tudo liberado, sem cobrança"; ativo com próxima cobrança, valor e "Cartão pelo Mercado Pago"; recusado "Não conseguimos cobrar" + "Trocar cartão no Mercado Pago"; confirmando com spinner; cancelar com pergunta e a data até quando segue usando); chave Mensal/Anual da folha mostra R$ 39,90 e R$ 33,25/mês; "Agenda automática" é uma chave ligável que soma o valor da faixa ao total; estados da prancha v2 (`/mnt/project-files/planos-site/prancha-planos-v2.html`, `v2-2-app.png`): 4 uso do mês com barras, 7 aviso 80%, 8 pausado a 100%, 9 pacote de mensagens, 10 Ajustar plano (faixas, Agenda automática, Mensal/Anual); erro de action aparece em toast, nunca em branco.
- [ ] **Step 2: Test e2e** `plano.spec.ts`: com `BILLING_ENABLED` ausente (padrão do CI) a lista de Ajustes **não** tem a linha "Plano" e `/ajustes/plano` dá 404.
- [ ] **Step 3: Run** → FAIL.
- [ ] **Step 4: Implement** seguindo a prancha v2 (`/mnt/project-files/planos-site/prancha-planos-v2.html`) e as regras de UX do projeto; campo "E-mail da sua conta Mercado Pago" preenchido com `defaultPayerEmail`, fonte ≥ 16 px; botão de assinar redireciona para `url` com spinner enquanto espera.
- [ ] **Step 5: Run** unitário e e2e → PASS. **Commit** `feat(billing): seção Plano em Ajustes (desligada por chave)`.

---

### Task 9: Admin lê as assinaturas reais

**Files:**
- Modify: `src/features/admin/queries.ts` (corpo apenas; `BILLING_LIVE = billingEnabled()`); nenhuma mudança nas telas
- Create: `src/features/admin/billing-rows.ts` (mapeamento puro)
- Test: `tests/unit/admin-billing-rows.test.ts`, ajustar `tests/db/admin-access.test.ts` só se quebrar

**Interfaces:**
- Produces: `toOverviewRow(r: BillingSubJoinRow): OverviewRow` e `toPaymentRow(r: BillingPaymentJoinRow): PaymentRow`, com os valores fixos da spec §7.9 (`founder=false`, `trialEndsAt=null`, `seats=1`, `activeProfessionals=1`, `mrrCents` = mensal ou anual ÷ 12, `pastDueSince` = `updated_at` quando `past_due`, `daysPastDue` calculado, `cancelReason=null`, `method="card"`, `feeCents/netCents/periodStart/periodEnd/dueAt=null`). `MrrMonthRow[]` e eventos continuam vazios.

- [ ] **Step 1: Test** dos dois mapeadores (anual de R$ 399 → `mrrCents` 3325; `past_due` com 3 dias → `daysPastDue` 3; cancelada → `canceledAt` preenchido).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Leitura como dono do banco com `requireAdmin()` (padrão de `platform.ts`); sem views nem papel `bubbly_admin`. Chave desligada mantém a tela "Cobrança ainda não está no ar".
- [ ] **Step 4: Run** → PASS. **Commit** `feat(admin): Assinantes e Pagamentos leem a cobrança real quando ligada`.

---

### Task 10: Site com os planos

**Files:**
- Create: `scripts/site-planos.mjs` (exporta `applyPlans(html: string, data: PlansJson): string`; rodar `node scripts/site-planos.mjs` reescreve os dois HTML; `--check` só compara), `site/public/js/planos.js` (chave Mensal/Anual, ~30 linhas, sem lib)
- Modify: `site/public/index.html`, `site/public/barbearia.html` (seção `#planos`, textos de "14 dias grátis" em hero, CTA final, meta description, JSON-LD e FAQ), `site/public/css/home.css` (estilos da prancha; classes `.plans*` atuais substituídas), `site/README.md`
- Test: `tests/unit/site-planos.test.ts`

**Interfaces:**
- Consumes: `src/features/billing/plans.json`.
- Produces: marcadores no HTML (`data-price="individual.month"`, `individual.year`, `individual.monthEq`, `empresa_2_3.month` etc., `data-launch-free`); `applyPlans` preenche textos, reescreve o JSON-LD `offers` do `SoftwareApplication` (preço do Individual, sem "14 dias") e põe `hidden` em `[data-launch-free]` quando `launchFree` for `false`.

- [ ] **Step 1: Test** `applyPlans` é idempotente; os dois HTML do repositório já estão iguais ao que o script gera (teste falha se alguém mudar `plans.json` sem rodar o script); não sobra "14 dias grátis" nem "Essencial" nem "R$ 49,90" nas duas páginas; JSON-LD é JSON válido com `price` "39.90".
- [ ] **Step 2: Run** `pnpm vitest run tests/unit/site-planos.test.ts` → FAIL.
- [ ] **Step 3: Implement** a seção exatamente como a prancha (`1-site-salao-desktop.png`, `2-site-barbearia-celular-anual.png`): Individual disponível com CTA "Começar grátis" (`https://app.bubbly.app.br/login?criar=1`, com `&seg=barbearia` na barbearia), Empresa "em breve" com faixas e CTA de WhatsApp (`wa.me/5512997041551` com texto pronto), faixa Agenda automática "em breve", linha Mercado Pago, faixa "Grátis no lançamento" com Bolha no salão e Topete na barbearia (reusar o SVG já presente em `barbearia.html`), FAQ "Quanto custa?" com o texto da prancha (versão barbearia fala "barbearia com equipe"). Lista de recursos só com o que está no ar. Preço legível sem JS (mensal por padrão). DECISÃO 07/12 10h07: **carrossel com 4 cartões** (Individual, Empresa 2 a 3 "MAIS ESCOLHIDO", 4 a 6, 7 a 10; abre no 2 a 3; setas no computador, deslizar no celular), cada um com chave "+ Agenda automática" e botão **"Contratar"** para `https://app.bubbly.app.br/login?criar=1&plano=<planId>&ia=<0|1>&periodo=<m|a>` (salvar a escolha até o login, como já é feito com `seg`); Empresa e Agenda automática com `available: true` no site; sem "em breve". No app, `/ajustes/plano?plano=...` abre a folha 11 "Contratar" já marcada (total = base + IA) e segue para o Mercado Pago. Também: no celular os cartões de plano rolam para o lado (CSS scroll-snap, cartão a 86% da largura, pontinhos que indicam o plano visível), como na prancha v2 `docs/superpowers/arquivo/specs/2026-12-07-prancha-planos-v2.html`; inclui o bloco "O que está incluído por mês" e o FAQ das mensagens.
- [ ] **Step 4: Run** o teste → PASS; abrir `python3 -m http.server -d site/public 8080` e conferir celular 375 px e desktop sem estouro lateral. **Commit** `feat(site): planos e preços do Bubbly (salão e barbearia)`.

---

### Task 11: Fichas, decisões e fechamento

**Files:**
- Create: `docs/modulos/assinatura.md` (arquivos, tabelas, variáveis, fluxo, estados, como ligar), linha em `docs/modulos/README.md`
- Modify: `docs/decisoes/README.md` (decisões desta thread: cortesia por variável, app MP separada, opção A, sem bloqueio), `docs/modulos/admin.md` (Assinantes/Pagamentos leem `billing_*` com a chave), `docs/modulos/plataforma.md` (tabelas e worker), `docs/decisoes/individual-x-empresa.md` (Plano no ar, desligado)

- [ ] **Step 1:** escrever as fichas; incluir o checklist "Antes de ligar" do §10 da spec, com `launchFree: false` + `node scripts/site-planos.mjs`.
- [ ] **Step 2: Verificação final** (no PC, banco `_test`): `pnpm typecheck`, `pnpm lint`, `pnpm test` (suíte inteira uma vez) e `pnpm test:e2e -- --trace off` só `plano.spec.ts` e `ajustes.spec.ts`. Esperado: tudo verde; reportar números reais.
- [ ] **Step 3: Revisão** por outro Sonnet no branch inteiro, com a spec e o Review Focus em mãos; corrigir o que ele apontar.
- [ ] **Step 4: Commit** `docs(billing): ficha da assinatura e decisões`; abrir PR (rascunho) e esperar o CI. **Não ligar `BILLING_ENABLED` nem mergear sem os ok do Fernando** (cada merge exige card de decisão).


### Task 12: Direitos por plano (entitlements), sem bloqueio

**Files:** Create `src/features/billing/entitlements.ts`, `tests/unit/billing-entitlements.test.ts`.

**Interfaces:**
- Consumes: `getPlan`, `PLANS` (Task 1).
- Produces: `entitlementsFor(planId: PlanId, withAutoAgenda: boolean): { seats: number; msgFranchise: number; aiConversations: number; aiMsgsPerConversation: number; autoAgenda: boolean }` e `usageState(used: number, franchise: number): "ok" | "warn80" | "capped"`. Nada chama isso para bloquear: o enforcement fica atrás de `BILLING_ENFORCE` (desligado).

- [ ] **Step 1: Test** franquia agrupada pela faixa (2–3 → 3 vagas × 400 = 1200; 4–6 → 2400; 7–10 → 4000; individual sem franquia de mensagens: `msgFranchise: Infinity`, IA 150 conversas); IA pelo mesmo agrupamento (70 conversas × vagas, 5 msgs); adicionar pessoa dentro da faixa não muda nada nem exige ação; `usageState(959,1200)==="ok"`, `(960,1200)==="warn80"`, `(1200,1200)==="capped"`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** função pura. **Step 4: Run** → PASS. **Commit** `feat(billing): regra pura de direitos por plano (sem bloqueio)`.

### Task 13: Pacote de mensagens avulso (desligado)

**Decisão 07/12:** nunca ficar no prejuízo. Opção A (só pacote avulso, sem aumento mensal fixo). Individual sem franquia de mensagens (WhatsApp próprio); Agenda automática do Individual com teto de 150 conversas. Aviso aos 80% da franquia; ao chegar a 100% a IA e os avisos automáticos pausam (sem tolerância de 125%) até a pessoa comprar um pacote ou virar o ciclo. Pacote avulso, pago uma vez no Mercado Pago (Pix ou cartão, não é assinatura): 500 msgs R$44,90 e 1000 msgs R$84,90 (margem ~45% sobre R$0,045 + taxa MP), valem até o fim do ciclo seguinte. Valores em `plans.json` (`packs`).

**Files:** Modify `plans.json`; Create `src/features/billing/packs.ts`, `tests/unit/billing-packs.test.ts`; migration `billing_message_packs` (próximo número livre, RLS como as outras).

**Interfaces:** `packs: { id: "msgs_500" | "msgs_1000"; cents: number; messages: number }[]`; `remainingMessages(franchise: number, used: number, packsBought: number[]): number`.

- [ ] **Step 1: Test** `remainingMessages(1200,1200,[500])===500`; pacote não compra além do ciclo; valor do pacote vem de `plans.json`, nunca do input.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** regra e tabela; **sem tela de compra nem bloqueio** (flags desligadas). **Step 4: Run** → PASS. **Commit** `feat(billing): pacote de mensagens avulso (desligado)`.

---

## Parte 2 · Cancelamento, cortesia e pós-cancelamento (tarefas 14 a 20)

**Origem:** decisões do Fernando em 07/12/2026 e prancha aprovada `Projetos\bubbly\prancha-cancelamento-cortesia.html` (8 pranchas: Ajustes › Plano, cancelar em 3 etapas, "Ficou · ganhou 14 dias", "Cancelou · 90 dias só consulta", "Conta encerrada", Admin · conceder cortesia). A UI segue a prancha, com os textos dela. As tarefas 1 a 13 não mudam; as daqui em diante estendem os arquivos que elas criaram.

**Regras decididas (valem para todas as tarefas abaixo):**
- Cancelar não corta na hora: o estabelecimento usa normalmente até `current_period_end`. **Os 90 dias de "só consulta" começam no fim do período pago**, não no clique.
- No início do "só consulta": novas reservas e automações param (resposta automática e IA do WhatsApp, lembretes, link do sinal `/p/[token]`, avisos automáticos). DECISÃO 07/12: nenhum aviso é enviado aos clientes finais do estabelecimento; só o dono é avisado.
- Durante os 90 dias: ver agenda e clientes, exportar dados (`exportTenantData`), apagar já (`deleteAccountData`, não dá para desfazer) ou reativar pagando, com tudo de volta.
- E-mail ao responsável 7 dias antes do fim dos 90 dias.
- Depois dos 90 dias: apaga os dados de operação e guarda só o exigido por lei (pagamentos e notas fiscais `billing_*`, "pelo prazo legal", sem fixar anos). O login continua e leva à tela "Conta encerrada", com "Começar de novo" (conta vazia, links novos; o link antigo não volta).
- Cortesia por período (14 dias, 1, 2 ou 3 meses): usa tudo sem pagar e a cobrança volta sozinha no fim. Origem `cancel_offer` (etapa 1 ou 2 do cancelar) ou `admin`. A cortesia por e-mail da Task 1 (`BILLING_COURTESY_EMAILS`) continua e nunca entra no pós-cancelamento.
- Tudo atrás de `BILLING_ENABLED`: com a chave desligada nenhum job, guarda ou tela nova age.

**Review Focus (parte 2):**
1. **Cancelar e reativar antes do fim do período pago:** nada entra em "só consulta" e nenhuma mensagem sai para clientes (Task 16).
2. **Reativar no dia 89:** `read_only_since`/`purge_at` zerados na ativação; o job do dia seguinte não apaga nada (Task 16).
3. **Oferta de 14 dias aceita duas vezes** (duplo clique, duas abas, ou de novo no mês seguinte): uma única cortesia `cancel_offer` por assinatura (Task 15).
4. **Ação de escrita nova criada depois desta parte** sem a guarda: o teste de varredura da Task 17 falha.
5. **Tabela nova com `tenant_id` criada no futuro:** o teste da Task 18 pega se a limpeza dos 90 dias não a apagar.

---

### Task 14: Regra pura do pós-cancelamento

**Files:** Create `src/features/billing/closure.ts`; Test `tests/unit/billing-closure.test.ts`.

**Interfaces:**
- Produces: `READ_ONLY_DAYS = 90`; `PURGE_WARN_DAYS = 7`; `type AccountPhase = "normal" | "read_only" | "closed"`; `closureDates(periodEnd: Date): { readOnlyFrom: Date; purgeAt: Date; warnAt: Date }`; `accountPhase(t: { readOnlySince: Date | null; closedAt: Date | null }): AccountPhase` (`closedAt` vence `readOnlySince`).

- [ ] **Step 1: Test:** `closureDates(2027-01-07T03:00Z)` → `readOnlyFrom` 07/01, `purgeAt` 2027-04-07T03:00Z, `warnAt` 2027-03-31T03:00Z (as datas da prancha); `accountPhase` dos três casos.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** função pura (soma de dias em ms, sem fuso). **Step 4: Run** → PASS. **Commit** `feat(billing): datas e fases do pós-cancelamento`.

---

### Task 15: Cancelar em 3 etapas e cortesia por período

**Files:**
- Create: migration (próximo número livre: hoje a maior é `0110`; conferir PRs abertos) com `billing_courtesy_grants` (`id uuid pk`, `tenant_id` fk cascade, `subscription_id` fk null, `days int not null`, `source text check in ('cancel_offer','admin')`, `reason text null`, `granted_by text null` fk `user`, `starts_at`, `ends_at timestamptz not null`, `created_at`; RLS de leitura igual às outras `billing_*`; índice único parcial `(subscription_id) where source = 'cancel_offer'`), `billing_subscriptions.cancel_reason text null`, `billing_subscriptions.marketing_opt_in boolean not null default false`, e em `tenants`: `read_only_since`, `purge_at`, `purge_warned_at`, `closed_at` (todas `timestamptz null`), com índice parcial em `purge_at where purge_at is not null`.
- Create: `src/features/billing/courtesy.ts`, `src/features/billing/ui/CancelFlow.tsx` (substitui o uso de `CancelPlanSheet.tsx` da Task 8), `src/features/billing/ui/StayedCard.tsx`.
- Modify: `src/db/schema.ts`, `src/features/billing/actions.ts`, `src/features/billing/apply.ts`, `src/features/billing/view.ts`, `src/features/billing/sync-run.ts`, `src/features/admin/billing-rows.ts` (`cancelReason` lido da coluna).
- Test: `tests/db/billing-courtesy.test.ts`, ampliar `tests/db/billing-actions.test.ts` e `tests/unit/billing-plan-ui.test.tsx`.

**Interfaces:**
- Consumes: `BillingGateway`, `cancelSubscriptionAction` e `PlanView` (Task 7), `applyPreapproval` (Task 4).
- Produces (`courtesy.ts`): `type CourtesySource = "cancel_offer" | "admin"`; `COURTESY_DAYS = [14, 30, 60, 90] as const`; `grantCourtesy(db: Db, gw: BillingGateway, input: { tenantId: string; days: (typeof COURTESY_DAYS)[number]; source: CourtesySource; reason?: string; grantedBy?: string }, now: Date): Promise<{ endsAt: Date; nextPaymentAt: Date }>`; `activeCourtesy(db: Db, tenantId: string, now: Date): Promise<{ endsAt: Date } | null>`; `resumeEndedCourtesies(gw: BillingGateway, now: Date): Promise<number>`.
- Produces (`actions.ts`): `acceptRetentionOfferAction(): Promise<ActionResult<{ nextPaymentAt: string }>>`; `cancelSubscriptionAction(input: { reason: unknown; marketingOptIn: unknown }): Promise<ActionResult<{ usableUntil: string; readOnlyUntil: string }>>` (troca a assinatura sem parâmetro da Task 7). Motivos: `"caro" | "pouco_movimento" | "nao_consegui_usar" | "outro_sistema" | "outro"`.
- Produces (`view.ts`): `PlanView` ganha `courtesyUntil: string | null` e `retentionOfferUsed: boolean`.

- [ ] **Step 0: Conferir no sandbox do MP** (Remote Control no PC, conta de teste) como adiar uma cobrança de preapproval ativa: `PUT /preapproval/{id}` com `status: "paused"` e depois `"authorized"`, ou trocar `auto_recurring.start_date`/`next_payment_date`. Anotar na ficha qual funcionou e se a retomada cobra na hora. A Task segue com o que não cobra antes de `ends_at`.
- [ ] **Step 1: Test de banco** de `courtesy.ts` (gateway falso): conceder 14 dias com próxima cobrança em 07/01 → `nextPaymentAt` 21/01 e uma linha em `billing_courtesy_grants`; segunda `cancel_offer` na mesma assinatura → erro `BILLING_OFFER_USED` (código novo em `lib/errors.ts`, texto "Você já usou essa oferta."); `paused` vindo do MP durante cortesia ativa **não** vira `past_due` (ajuste em `applyPreapproval`); `resumeEndedCourtesies` retoma só as vencidas e é idempotente.
- [ ] **Step 2: Test das actions:** aceitar oferta duas vezes seguidas → uma cortesia e uma chamada ao gateway; cancelar grava `cancel_reason`, `marketing_opt_in`, `cancel_at_period_end` e devolve `usableUntil` = `current_period_end` e `readOnlyUntil` = `closureDates(...).purgeAt`; motivo fora da lista → `VALIDATION`.
- [ ] **Step 3: Test de UI:** as 3 etapas da prancha ("Etapa 1 de 3" oferta com as duas datas; etapa 2 com os 5 motivos e, para "Está caro para mim agora", o bloco "Fique mais 14 dias grátis" (só se `retentionOfferUsed` for falso); etapa 3 com a linha do tempo "Até / De … a … / Depois de …", o "Receber novidades da Bubbly" desmarcado por padrão e "Mudei de ideia, quero ficar"); cartão "Que bom que você ficou!" com a nova data.
- [ ] **Step 4: Run** → FAIL. **Step 5: Implement.** Fluxo inteiro dentro de um sheet (sem página nova); `sync-run.ts` chama `resumeEndedCourtesies` na mesma rodada. **Step 6: Run** → PASS. **Commit** `feat(billing): cancelar em 3 etapas e cortesia por período`.

---

### Task 16: Entrar no "só consulta" e avisar os clientes

**Files:**
- Create: `src/features/billing/closure-run.ts`.
- Modify: `src/worker/index.ts` (fila `account-closure`, de hora em hora, só com `billingEnabled()`, mesmo formato de `PAYMENTS_QUEUE`), `src/features/billing/apply.ts` (ativação zera `read_only_since`, `purge_at`, `purge_warned_at` do estabelecimento na mesma transação).
- Test: `tests/db/billing-closure-run.test.ts`, ampliar `tests/db/billing-apply.test.ts`.

**Interfaces:**
- Consumes: `closureDates` (Task 14), envio de WhatsApp já usado pelos lembretes (`reminders`/`messaging`, pela instância do estabelecimento).
- Produces: `type ClosureDeps = { sendClientMessage: (tenantId: string, clientPhone: string, text: string) => Promise<boolean>; sendEmail: typeof sendEmail; purge: (tenantId: string) => Promise<void> }`; `runAccountClosure(deps: ClosureDeps, now?: Date): Promise<{ enteredReadOnly: number; clientsNotified: number; warned: number; purged: number; failed: number }>` (esta task faz a primeira parte; a Task 18 completa `warned` e `purged`).

- [ ] **Step 1: Test** (deps falsas): assinatura `canceled` com `current_period_end` passado e estabelecimento sem cortesia → `read_only_since` = `current_period_end` e `purge_at` = +90 dias; **período ainda não acabou → nada muda e nenhuma mensagem sai**; cada cliente com horário futuro `pending_confirmation`/`confirmed`/`reschedule_requested` recebe uma mensagem só, mesmo rodando o job duas vezes; texto: "Oi, {primeiro nome}! Seu horário em {estabelecimento} no dia {dd/mm} às {hh:mm} continua marcado, mas a confirmação automática foi desligada. Se precisar remarcar ou cancelar, fale direto com {estabelecimento}."; falha no envio de um cliente não impede os outros; e-mail da cortesia (`isCourtesyEmail`) nunca entra; reativar (preapproval `authorized` na linha nova) zera as colunas.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**, marcando o envio por agendamento para não repetir (coluna ou `owner_notices`, o que já existir para "enviado uma vez"; não criar tabela nova só para isso). **Step 4: Run** → PASS. **Commit** `feat(billing): conta entra em só consulta no fim do período pago`.

---

### Task 17: Guarda de escrita e automações paradas no "só consulta"

**Files:**
- Modify: `src/lib/tenant.ts` (nova `requireWritableTenant()`), `src/lib/errors.ts` (`ACCOUNT_READ_ONLY`: "Sua conta está só para consulta. Reative o plano para voltar a agendar."), as server actions de escrita que hoje chamam `requireTenant()`, `src/features/messaging/inbound.ts` (não responde nem chama IA), os jobs `send-reminders`, `owner-notices`, `auto-done`, `recurring-expenses`, `payments-sync` (filtram `tenants.read_only_since is null`), `src/features/payments/pay-page.ts` (`loadPayView` devolve `null`).
- Test: `tests/unit/writable-guard.test.ts`, `tests/db/read-only-tenant.test.ts`.

**Interfaces:**
- Produces: `requireWritableTenant(): Promise<Awaited<ReturnType<typeof requireTenant>>>` (lança `ACCOUNT_READ_ONLY` quando `read_only_since` ou `closed_at` não é nulo); `isTenantReadOnly(tenantId: string): Promise<boolean>`.

- [ ] **Step 1: Test de varredura** (`writable-guard.test.ts`): lê todo arquivo `"use server"` em `src/features` e falha se alguma action exportada chamar `requireTenant()` fora da lista permitida: `billing/actions.ts`, `salon/actions.ts` só `exportMyData` e `deleteAccount`, ações de suporte e de sessão. A lista fica no próprio teste, com o motivo de cada item.
- [ ] **Step 2: Test de banco:** estabelecimento em "só consulta": criar agendamento → `ACCOUNT_READ_ONLY`; ler agenda e clientes funciona; mensagem recebida no WhatsApp não gera resposta nem chamada de IA; lembretes e avisos do job não saem para ele e saem para outro estabelecimento normal; `/p/[token]` dá 404.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement** trocando `requireTenant()` por `requireWritableTenant()` só nas actions de escrita (leitura fica como está). **Step 5: Run** os dois arquivos e os testes já existentes dos módulos tocados → PASS. **Commit** `feat(billing): só consulta bloqueia escrita e automações`.

---

### Task 18: Aviso de 7 dias e limpeza depois dos 90 dias

**Files:**
- Create: `src/features/billing/purge.ts`, `src/features/billing/closure-email.ts`.
- Modify: `src/features/billing/closure-run.ts` (liga `warned` e `purged`), `src/worker/index.ts` (deps reais).
- Test: `tests/db/billing-purge.test.ts`, ampliar `tests/db/billing-closure-run.test.ts`.

**Interfaces:**
- Consumes: `sendEmail` (`lib/email.ts`), `deleteAccountData` só como referência do que já é removido fora do banco (Google e instância do WhatsApp).
- Produces: `KEEP_TABLES = ["tenants", "billing_subscriptions", "billing_payments", "billing_courtesy_grants", "billing_events", "memberships"] as const`; `purgeTenantData(tenantId: string, deps: { revokeGoogle: (userId: string) => Promise<void>; removeInstance: (instance: string) => Promise<void> }, now: Date): Promise<void>`; `closureWarningEmail(input: { name: string; purgeAt: Date; reactivateUrl: string; exportUrl: string }): Email`.

- [ ] **Step 1: Test** de `purgeTenantData`: depois de rodar, **toda tabela de `public` com coluna `tenant_id` que não está em `KEEP_TABLES` tem 0 linhas daquele estabelecimento** (a lista vem de `information_schema.columns`, não escrita à mão); outro estabelecimento fica intacto; `tenants` mantém a linha com nome "Estabelecimento encerrado", `whatsapp_instance` nulo, tokens públicos trocados (link do mapa, calendário) e `closed_at` = agora; `billing_*` e o usuário continuam.
- [ ] **Step 2: Test** do job: `now >= warnAt` e `purge_warned_at` nulo → um e-mail e grava `purge_warned_at` (rodar de novo não reenvia); `now >= purge_at` → limpa e `purged` 1; reativado no meio do caminho → não limpa; falha do e-mail não impede a limpeza de outro estabelecimento.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** Uma transação por estabelecimento; chamadas fora do banco antes, com `.catch` como em `delete-account.ts`; e-mail com assunto "Seus dados na Bubbly serão apagados em 7 dias" e botões "Reativar" (`/ajustes/plano`) e "Exportar meus dados"; nunca logar e-mail. **Step 5: Run** → PASS. **Commit** `feat(billing): aviso de 7 dias e limpeza no fim dos 90 dias`.

---

### Task 19: Telas "só consulta" e "Conta encerrada"

**Files:**
- Create: `src/features/billing/ui/ReadOnlyCard.tsx`, `src/app/(app)/conta-encerrada/page.tsx`, `src/features/billing/ui/AccountClosed.tsx`, `src/features/shell/ReadOnlyBanner.tsx`.
- Modify: `src/features/billing/view.ts` (`PlanView.state` ganha `"read_only"`; campo `readOnlyUntil: string | null`), `src/features/billing/actions.ts` (`startSubscriptionAction` aceita `read_only`; nova `restartAccountAction(): Promise<ActionResult<{ redirect: string }>>`), layout de `src/app/(app)` (com `closed_at` redireciona para `/conta-encerrada`; com `read_only_since` mostra a faixa).
- Test: ampliar `tests/unit/billing-plan-ui.test.tsx`, `tests/db/billing-actions.test.ts`, `tests/e2e/plano.spec.ts`.

**Interfaces:**
- Consumes: `ExportDataButton` e `DeleteAccountSheet` (`features/salon`), `accountPhase` (Task 14).

- [ ] **Step 1: Test de UI:** "Sua conta está só para consulta até {dd/mm}. Reative até lá e nada se perde."; linhas "Ver agenda e clientes · Liberado" e "Novos agendamentos e link de reservas · Pausado"; "Exportar meus dados", "Apagar meus dados agora" (aviso "Não dá para desfazer"), botão "Reativar por R$ 39,90 por mês" (valor de `plans.json` do plano anterior); "Conta encerrada" com a data em que os dados foram apagados, "Começa do zero", "Link de reservas novo · O antigo não volta a funcionar", "Pagamentos e notas fiscais, pelo prazo legal", "Começar de novo" e "Falar com o suporte".
- [ ] **Step 2: Test das actions:** reativar em "só consulta" cria a linha `pending` normal; `restartAccountAction` só funciona com `closed_at`, zera `closed_at`/`read_only_since`/`purge_at` e devolve `/onboarding`; com a chave desligada, `/conta-encerrada` dá 404.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement** seguindo a prancha; ações em sheet. **Step 5: Run** → PASS. **Commit** `feat(billing): telas de só consulta e conta encerrada`.

---

### Task 20: Admin concede cortesia, fichas e fechamento da parte 2

**Files:**
- Create: `src/features/admin/courtesy-actions.ts`, `src/features/admin/ui/CourtesySheet.tsx`, `src/features/admin/ui/CourtesyHistory.tsx`.
- Modify: a página de detalhe do assinante em `src/app/admin` (blocos da prancha), `docs/modulos/assinatura.md`, `docs/modulos/admin.md`, `docs/modulos/plataforma.md` (fila `account-closure`, colunas novas de `tenants`), `docs/decisoes/README.md` (regras desta parte).
- Test: `tests/db/admin-courtesy.test.ts`.

**Interfaces:**
- Consumes: `grantCourtesy`, `COURTESY_DAYS` (Task 15), `requireAdmin`, `logAdminAccess`.
- Produces: `grantCourtesyAdminAction(input: { tenantId: unknown; days: unknown; reason: unknown; notify: unknown }): Promise<ActionResult<{ endsAt: string }>>`.

- [ ] **Step 1: Test:** sem admin → negado; concede 3 meses com motivo "Parceira de lançamento" → linha `admin` com `granted_by`, registro em `admin_audit_log`; `notify: true` chama push/WhatsApp e e-mail ao responsável (deps falsas); histórico lista cortesias e ofertas na ordem da prancha (Data, Duração, Origem, Motivo).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** seguindo a prancha "Admin · conceder cortesia" (resumo "Sem cobrança até … Próxima cobrança: …, R$ …" antes de confirmar). **Step 4: Run** → PASS.
- [ ] **Step 5: Fichas:** atualizar os quatro documentos acima, incluindo o resultado do Step 0 da Task 15.
- [ ] **Step 6: Verificação final** no PC, banco `_test`: `pnpm typecheck`, `pnpm lint`, `pnpm test` (suíte inteira uma vez), `pnpm test:e2e -- --trace off` só `plano.spec.ts` e `ajustes.spec.ts`. Reportar números reais.
- [ ] **Step 7: Revisão** por outro Sonnet no branch inteiro, com este plano, a prancha e o Review Focus da parte 2; corrigir o que ele apontar. **Commit** `feat(admin): conceder cortesia e fichas do pós-cancelamento`. **Não ligar `BILLING_ENABLED` nem mergear sem o ok do Fernando.**
