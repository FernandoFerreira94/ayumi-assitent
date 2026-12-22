# Teste grátis de 14 dias · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cada conta ganha `trial_ends_at`; com a cobrança ligada, o fim do teste sem assinatura leva ao "só consulta" já existente, com tela, faixa, avisos e admin.

**Architecture:** coluna em `tenants` com default SQL; função pura `trial.ts`; o job `account-closure` (`closure-run.ts`) ganha os passos do teste; `view.ts` ganha o estado `trial` e o motivo do só consulta; UI pequena em `features/billing/ui` e `features/shell`.

**Tech Stack:** Next.js (app router, server actions), Drizzle + Postgres (migrations SQL em `src/db/migrations`), pg-boss worker, Vitest, Resend, web push.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-10-teste-gratis-14-dias-design.md` (ler antes). Prancha: `Projetos\bubbly\prancha-teste-14-dias.html`.

## Global Constraints

- Nada age com `BILLING_ENABLED` desligado (view devolve `off`, job não roda, faixa não aparece).
- Data de corte: `LAUNCH_TRIAL_END = new Date("2027-01-15T02:59:59.999Z")` (14/01/2027 23:59:59.999 em São Paulo). `TRIAL_DAYS = 14`. `TRIAL_WARN_DAYS = 3`.
- Datas na tela/e-mail em `America/Sao_Paulo` com `fmtPlanDay`/`fmtPlanDate` (`ui/status-line.ts`).
- Cortesia por e-mail (`isCourtesyEmail`/`tenantInCourtesy`) nunca recebe estado, aviso nem só consulta do teste.
- Nada enviado a clientes finais. Nunca logar e-mail (`errCode`).
- Migration nova: `0145_tenant_trial.sql` (0135 já é billing_test na main; 0136-0143 reservadas por outras threads). O guard do repo exige `.claude/liberar-migrations` criado **pelo usuário**; não burlar.
- Banco de teste só `*_test` (Docker `bubbly-local-db:5451` ou o da worktree), nunca `.env.local`.
- Textos neutros, pt-BR, visual leve (uma faixa, um cartão). Fonte >= 16px em botões.
- Ao final: ficha `docs/modulos/assinatura.md` atualizada e `graphify update .`.

## Review Focus

- Conta que assina durante o teste e o teste vence: não pode ir para só consulta (teste de banco no Task 3).
- Conta com assinatura `pending` recente no vencimento: não vai para só consulta (Task 3).
- Rodada do job já dentro do último dia sem o aviso de 3 dias enviado: manda só o do último dia, uma vez (Task 3).
- Duas rodadas simultâneas: aviso sai uma vez (reserva condicional, Task 3).
- Conta em só consulta vinda do teste que assina: `apply.ts` já zera `read_only_since`; o cartão volta ao normal (Task 4, teste da view).

---

### Task 1: Coluna `trial_ends_at` e regras puras

**Files:**
- Create: `src/db/migrations/0145_tenant_trial.sql`, `src/features/billing/trial.ts`, `tests/unit/billing-trial.test.ts`
- Modify: `src/db/schema.ts` (tabela `tenants`, perto de `readOnlySince` ~l.166), `tests/db/billing-schema.test.ts`

**Interfaces — Produces:**
- `tenants.trialEndsAt: Date` (not null), `tenants.trialWarnedAt: Date | null`, `tenants.trialLastDayAt: Date | null`
- `trial.ts`: `TRIAL_DAYS = 14`, `TRIAL_WARN_DAYS = 3`, `LAUNCH_TRIAL_END: Date`, `trialEndFor(createdAt: Date): Date` (= max(created+14d, LAUNCH_TRIAL_END)), `trialInfo(trialEndsAt: Date, now: Date): { active: boolean; daysLeft: number; lastDays: boolean; lastDay: boolean }` — `daysLeft` = dias de calendário em SP até o dia do fim (no último dia = 0); `lastDays` = active && daysLeft <= 3; `lastDay` = active && daysLeft === 0.

- [ ] **Step 1: testes unitários** em `billing-trial.test.ts`: `trialEndFor(new Date("2026-12-10T12:00Z"))` === LAUNCH_TRIAL_END; `trialEndFor(new Date("2027-01-10T15:00Z"))` === `2027-01-24T15:00Z`; `trialInfo(LAUNCH_TRIAL_END, new Date("2027-01-11T12:00Z"))` → `{active:true, daysLeft:3, lastDays:true, lastDay:false}`; em `2027-01-14T23:00Z` (20h SP) → `daysLeft:0, lastDay:true`; em `2027-01-15T03:00Z` → `active:false`; em `2027-01-05T12:00Z` → `lastDays:false`.
- [ ] **Step 2:** rodar `npx vitest run tests/unit/billing-trial.test.ts` → FAIL.
- [ ] **Step 3:** implementar `trial.ts` (puro, sem `server-only`). Dia em SP via `Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"})`.
- [ ] **Step 4:** migration `0145_tenant_trial.sql` com cabeçalho de rollback no padrão da 0124:
  ```sql
  ALTER TABLE tenants
    ADD COLUMN trial_ends_at timestamptz,
    ADD COLUMN trial_warned_at timestamptz,
    ADD COLUMN trial_last_day_at timestamptz;
  UPDATE tenants SET trial_ends_at = greatest(created_at + interval '14 days', timestamptz '2027-01-15 02:59:59.999+00');
  ALTER TABLE tenants
    ALTER COLUMN trial_ends_at SET DEFAULT greatest(now() + interval '14 days', timestamptz '2027-01-15 02:59:59.999+00'),
    ALTER COLUMN trial_ends_at SET NOT NULL;
  ```
  e as colunas em `schema.ts` (`trialEndsAt` com `.notNull()` e sem default no Drizzle → usar `.default(sql\`...\`)` igual ao SQL, para inserts do Drizzle não mandarem null).
- [ ] **Step 5:** em `tests/db/billing-schema.test.ts`, teste: tenant inserido hoje tem `trial_ends_at` = `2027-01-15T02:59:59.999Z`. Rodar com `DATABASE_URL` do `_test` (`node scripts/migrate.mjs` antes). PARAR e avisar se o guard de migration bloquear: o usuário roda `New-Item C:\Users\ferna\Desktop\WebCode\Projetos\ayumi-teste-14d\.claude\liberar-migrations`.
- [ ] **Step 6:** commit `feat(billing): trial_ends_at e regras do teste de 14 dias`.

### Task 2: Avisos do teste (texto)

**Files:**
- Create: `src/features/billing/trial-notice.ts`, `tests/unit/billing-trial-notice.test.ts`
- Modify: `src/features/billing/closure-email.ts` (exportar `esc`/`dateBR`/botão se for reaproveitar; sem mudar o e-mail existente)

**Interfaces — Produces:**
- `trialPush(kind: "warn3" | "lastDay"): { title: string; body: string; url: "/ajustes/plano"; tag: string }`
- `trialEmail(input: { kind: "warn3" | "lastDay"; name: string; trialEndsAt: Date; subscribeUrl: string }): Omit<Email, "to">`

Texto fixo (da prancha):
- warn3 push: título "Seu teste grátis acaba em 3 dias", corpo "Assine em Ajustes > Plano para continuar sem parar.", tag `teste-3-dias`.
- lastDay push: "Seu teste grátis acaba hoje" / "Depois a conta fica só para consulta. Assine para seguir.", tag `teste-ultimo-dia`.
- E-mail assunto warn3 "Seu teste grátis na Bubbly acaba em 3 dias"; lastDay "Seu teste grátis na Bubbly acaba hoje". Corpo: "O teste grátis de <b>{name}</b> acaba em <b>{dd/mm/aaaa}</b>. Para seguir com agenda, lembretes e link de agendamento, assine o plano." + botão "Assinar" + rodapé "Se não assinar, a conta fica só para consulta por 90 dias e você pode assinar quando quiser, sem perder nada." Mesmo layout HTML do `closureWarningEmail`, nome escapado.

- [ ] Step 1: testes (assunto, data `14/01/2027` para LAUNCH_TRIAL_END, nome `<b>&</b>` escapado, url presente no html e no text). Step 2: FAIL. Step 3: implementar. Step 4: PASS. Step 5: commit `feat(billing): textos dos avisos do teste`.

### Task 3: Job — fim do teste e avisos

**Files:**
- Modify: `src/features/billing/closure-run.ts`, `tests/db/billing-closure-run.test.ts`

**Interfaces:**
- Consumes: Task 1 (`trialInfo`, colunas, `READ_ONLY_DAYS` via `closureDates`), Task 2 (`trialPush`, `trialEmail`).
- Produces: `ClosureDeps` ganha `pushTenant: (tenantId: string, msg: ReturnType<typeof trialPush>) => Promise<number>` (quantos aparelhos receberam); `ClosureRun` ganha `trialEnded`, `trialWarned`. `realClosureDeps()` implementa `pushTenant` com `pushFromEnv` + `withTenant` + `sendToAll` (igual a `notify.ts`; sem push configurado devolve 0).

Regras (spec §Regras): candidato sem "assinatura vigente" = nenhuma `billing_subscriptions` com status em (`active`,`past_due`) ou (`pending` e `created_at > now - 24h`) ou (`canceled` e `current_period_end > now`); `read_only_since is null and closed_at is null`; pular se `teamEmails` tem cortesia (mesma checagem do passo atual).

- [ ] **Step 1: testes de banco** (novos casos no arquivo existente, `now` fixo):
  1. teste vencido sem assinatura → `read_only_since = trial_ends_at`, `purge_at = trial_ends_at + 90d`, `trialEnded = 1`;
  2. vencido com `active` → nada muda;
  3. vencido com `pending` criada há 1 h → nada muda; com `pending` de 30 h → entra;
  4. vencido com membro em `BILLING_COURTESY_EMAILS` → nada;
  5. faltando 2 dias → 1 push `warn3` + e-mail ao dono, `trial_warned_at` setado; rodar de novo → nada novo;
  6. no último dia sem aviso anterior → só `lastDay` enviado, `trial_warned_at` e `trial_last_day_at` setados;
  7. e-mail e push falham (0 enviados) → reservas liberadas (`null`), `failed` incrementa;
  8. teste ativo com assinatura `active` → nenhum aviso.
- [ ] **Step 2:** rodar `npx vitest run tests/db/billing-closure-run.test.ts` (DATABASE_URL `_test`) → FAIL.
- [ ] **Step 3:** implementar `findTrialEnded(now)`, `findTrialToWarn(now)` e os laços em `runAccountClosure` **antes** do passo de cancelados, com update condicional (`isNull(readOnlySince)`, `isNull(trialWarnedAt)` / `isNull(trialLastDayAt)`) e reserva-libera como no aviso de 7 dias. Aviso conta como enviado se push > 0 ou algum e-mail saiu. E-mail só para `role = 'owner'` (`ownerEmails`), `subscribeUrl = ${appBase()}/ajustes/plano`.
- [ ] **Step 4:** PASS + `npx vitest run tests/db/billing-closure*.test.ts tests/unit/billing-closure.test.ts`.
- [ ] **Step 5:** commit `feat(billing): fim do teste leva a só consulta e avisa o dono`.

### Task 4: Tela — estado `trial`, só consulta pós-teste e faixa

**Files:**
- Modify: `src/features/billing/view.ts`, `src/features/billing/ui/status-line.ts`, `src/features/billing/ui/PlanCard.tsx`, `src/features/billing/ui/ReadOnlyCard.tsx`, `src/app/(app)/layout.tsx`, `src/features/shell/ReadOnlyBanner.tsx`
- Create: `src/features/shell/TrialBanner.tsx`
- Test: `tests/db/billing-view.test.ts` (criar se não existir; senão o teste de view existente), `tests/unit/billing-plan-ui.test.tsx`

**Interfaces:**
- `PlanView.state` ganha `"trial"`; `PlanView` ganha `trialEndsAt: string | null` e `readOnlyReason: "trial" | "canceled" | null`.
- `TrialBanner({ trialEndsAt, lastDay }: { trialEndsAt: Date; lastDay: boolean })`.

- [ ] **Step 1: testes.** View: com chave ligada, tenant sem assinatura e `trial_ends_at` futuro → `state:"trial"`, `trialEndsAt` ISO; com `active` → `active`; em só consulta sem nenhuma `canceled` → `state:"read_only"`, `readOnlyReason:"trial"`; com `canceled` → `"canceled"`; cortesia → `courtesy`. UI: `planStatusLine({state:"trial", trialEndsAt: LAUNCH_TRIAL_END.toISOString(), …})` === `"Teste grátis até 14/01"`; `PlanCard` em `trial` mostra "Teste grátis", "Faltam", "Grátis até 14/01/2027", número de dias restantes e botão "Escolher plano" (abre o `PlanSheet` existente, mesmo fluxo do estado `none`); `ReadOnlyCard` com `readOnlyReason:"trial"` mostra "Seu teste grátis acabou" e botão "Assinar …" (sem "Reativar").
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar. View: ler `trialEndsAt` junto de `readOnlySince`; `trial` quando não há `liveSub`, nem `pending`, nem `canceled` com período em curso, e `trialInfo(...).active`. `ReadOnlyBanner` ganha prop `cta` ("Reativar" | "Assinar"). Layout: query passa a trazer `t.trial_ends_at` e um `exists` de assinatura vigente (mesma regra do Task 3); com chave ligada e sem só consulta, `trialInfo(...).lastDays` → `<TrialBanner>` com o texto "Seu teste grátis acaba em N dias." / "Seu teste grátis acaba hoje." e link "Assinar" para `/ajustes/plano`. Linha de Ajustes usa `planStatusLine`. Card do teste (prancha v2, só componentes que já existem): mesmo `section.glass rounded-[1.4rem] p-4` e `head("sparkles","lavender")` do PlanCard, título "Teste grátis", subtítulo "Tudo liberado, sem cobrança."; `<dl>` com o `Row` existente: "Faltam" = `<span className="text-3xl font-bold text-primary-text">N</span> dias`, "Grátis até" = `fmtPlanDate`, "Depois" = "Escolha um plano"; botão `btn-tint min-h-13 rounded-2xl` "Escolher plano" (abre o `PlanSheet`); fora do cartão, `text-sm text-muted` "A cobrança começa quando você assinar.". Sem barra de progresso. Faixa: NÃO criar componente novo de visual: `TrialBanner` só monta o texto e reusa o markup do `ReadOnlyBanner` (extrair um `TopBanner({ text, cta })` comum se ajudar), mesmo fundo `bg-soft` no último dia. `ReadOnlyCard` com `readOnlyReason:"trial"`: texto "Seu teste grátis acabou. A conta fica só para consulta até **dd/mm**. Assine até lá e nada se perde.", linha pausada "Voltam quando assinar", botão "Assinar por R$ X por mês" (plano = primeiro `sellable`), resto igual.
- [ ] **Step 4:** PASS + `npx tsc --noEmit` + `npx eslint` nos arquivos.
- [ ] **Step 5:** commit `feat(billing): tela do teste grátis e faixa dos últimos dias`.

### Task 5: Admin, plans.json, Bolha e docs

**Files:**
- Modify: `src/features/admin/queries.ts` (`getOverview`), `src/features/admin/billing-rows.ts`, `tests/unit/admin-billing-rows.test.ts`, `src/features/billing/plans.json`, `src/features/bolha/knowledge.ts`, `docs/modulos/assinatura.md`, `docs/decisoes/README.md` (+1 linha)

**Interfaces:**
- `billing-rows.ts`: `TrialJoinRow = { tenantId; salonName; ownerName; ownerEmail; trialEndsAt: Date; createdAt: Date }` e `toTrialRow(r: TrialJoinRow): OverviewRow` (`status:"trialing"`, `planId:"individual"`, `planName:"Teste grátis"`, `amountCents:0`, `mrrCents:0`, `trialEndsAt`, demais nulos/padrão como `toOverviewRow`).

- [ ] **Step 1:** teste de `toTrialRow` (status, mrr 0, trialEndsAt). FAIL.
- [ ] **Step 2:** implementar; `getOverview` concatena uma 2ª query: tenants sem nenhuma linha em `billing_subscriptions` com status <> 'pending', `read_only_since is null`, `closed_at is null`, `trial_ends_at > now()`. Não mexer em mais nada do admin (outra thread trabalha lá: manter a mudança mínima).
- [ ] **Step 3:** `plans.json`: `sellable: false` nos 3 Empresa; rodar `node scripts/site-planos.mjs --check` e `npx vitest run tests/unit/billing-plans.test.ts tests/unit/site-planos.test.ts` (ajustar teste só se ele fixa `sellable` do Empresa). `knowledge.ts`: `trialDays: 14`.
- [ ] **Step 4:** ficha `assinatura.md`: seção "Teste grátis (0145)" com regras, colunas, passos do job, variáveis do Resend no **worker**, e pendência "ligar = `BILLING_ENABLED` + `launchFree:false` no mesmo dia". Linha no registro de decisões.
- [ ] **Step 5:** suíte: `npx vitest run tests/unit` + `tests/db/billing-*` no `_test`, `npx tsc --noEmit`, `npx eslint src`. `graphify update .`. Commit `feat(admin): contas em teste em Assinantes; docs do teste grátis`.
