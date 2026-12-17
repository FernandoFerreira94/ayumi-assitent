# Liberação de planos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o plano da conta valer de verdade, do primeiro acesso à troca, levar todo "Contratar" até o pagamento por Pix ou cartão e avisar 5 dias antes de o Pix vencer.

**Architecture:** Regras puras (vagas, início da cobrança, saldo em dias) ficam em módulos pequenos de `src/features/billing`. O servidor aplica as regras em um ponto só (`assertSeatAvailable` e as ações de cobrança). `tenants.plan` passa a ser atualizado pela confirmação do Mercado Pago. Cartão segue como assinatura; Pix é um pagamento por período, feito dentro do app, com renovação manual e avisos.

**Tech Stack:** Next.js App Router, Drizzle/Postgres, Mercado Pago (preapproval no cartão, Orders no Pix), vitest, Playwright.

**Spec:** `2026-12-16-liberacao-planos-design.md` (copiar spec e plano para `docs/superpowers/` no primeiro commit).

## Global Constraints

- Preços só de `src/features/billing/plans.json`, em centavos inteiros.
- `BILLING_ENABLED` continua desligada. Ligar, rodar migration em produção e juntar PR dependem de OK do Fernando.
- Teste: 14 dias, só Individual sem Agenda automática, só na primeira contratação.
- Pix: 5% de desconto (`pixDiscountPercent`), código válido por 24 h, aviso com 5 dias, tolerância de 3 dias.
- Todo contratar, subir e renovar passa por Pix ou cartão quando a cobrança está ligada. Nada é liberado antes da confirmação.
- Vagas: Individual 1; Empresa 3, 6 e 10. Conta profissional ativa.
- O valor e o plano nunca vêm do navegador sem validação no servidor.
- Regra visual leve: um cartão por informação, ações em folha, texto simples em português, alvo de toque de 44 px.
- Só começar depois que o PR 465 estiver na main (mexe em `FeaturesPanel.tsx`). O 462 já está.
- Execução local, em Sonnet. Testes de banco só no banco de teste (`assertTestDatabase`).

## Review Focus

1. Duas pessoas adicionam profissional ao mesmo tempo na última vaga: só uma entra (Tarefa 2).
2. A dona abre o pagamento do Empresa e desiste: plano, vagas e teste do Individual seguem iguais (Tarefa 6).
3. Conta que já tem mais gente que o plano permite: ninguém é desativado, só não adiciona (Tarefa 2).
4. O Mercado Pago avisa a mesma ativação duas vezes: o plano fica certo e nada duplica (Tarefa 6).
5. A pessoa paga o Pix e fecha o app, ou o aviso do Mercado Pago se perde: o plano é liberado mesmo assim, uma vez só (Tarefa 9).

## Entregas

| PR | Tarefas | Precisa da cobrança ligada? |
|---|---|---|
| 1. Entrada, vagas e telas | 1 a 4 | Não |
| 2. Assinar e trocar | 5 e 6 | Código pronto, chave desligada |
| 3. Pix e aviso de vencimento | 9 a 11 | Código pronto, chave desligada. Migration com OK |
| 4. Site até o pagamento | 7 | O aviso do anual aparece com `launchFree: false` |
| 5. Teste uma vez só | 8 | Migration com OK |

Ordem de execução: 1 a 6, 9 a 11, 7 e 8.

---

### Task 1: Primeiro acesso sem a pergunta da equipe

**Files:**
- Modify: `src/features/onboarding/EntrySalon.tsx` (remover `TeamQuestion` e o estado `team`)
- Modify: `src/features/salon/actions.ts` (`saveOnboardingSalon` deixa de ler `team`)
- Modify: `src/features/team/setup-checklist.ts`, `setup-checklist-server.ts` (passo a passo só com `plan === "empresa"`)
- Test: `tests/unit/entry-salon-team.test.tsx`, `tests/unit/setup-checklist.test.ts`, `tests/db/setup-checklist.test.ts`, `tests/e2e/primeiro-acesso.spec.ts`

**Interfaces:** Produces: `setupState` sem o campo `worksWithTeam`. A coluna `works_with_team` fica no banco, sem uso.

- [ ] **Step 1: Testes que falham**

```ts
it("não pergunta sobre equipe", () => {
  expect(screen.queryByText("Você trabalha só ou com equipe?")).toBeNull();
});
it("Individual não vê o passo a passo da equipe", () => {
  expect(setupState({ ...base, plan: "individual" }).show).toBe(false);
});
```

- [ ] **Step 2:** `npx vitest run tests/unit/entry-salon-team.test.tsx tests/unit/setup-checklist.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Remover a pergunta, a leitura de `team` e `worksWithTeam` das condições.
- [ ] **Step 4:** Rodar de novo e `npm run typecheck`. Esperado: PASS.
- [ ] **Step 5:** Commit `feat(entrada): toda conta nova começa no Individual`.

### Task 2: Vagas pelo plano e troca grátis

**Files:**
- Create: `src/features/billing/seats.ts`, `src/features/billing/free-plan-action.ts`
- Modify: `src/features/team/core.ts`, `src/lib/errors.ts`
- Test: `tests/unit/billing-seats.test.ts`, `tests/db/billing-seats.test.ts`, `tests/db/tenant-features.test.ts`

**Interfaces:**
- Produces: `seatLimit(i: { plan: "individual" | "empresa"; live: { planId: PlanId; pendingPlanId: PlanId | null } | null }): number`
- Produces: `countActiveProfessionals(tx: Tx): Promise<number>`
- Produces: `setFreePlanAction(input: { kind: unknown }): Promise<ActionResult>`
- Produces: erro `BILLING_SEATS_FULL`, com o limite em `field`.

- [ ] **Step 1: Testes que falham**

```ts
expect(seatLimit({ plan: "individual", live: null })).toBe(1);
expect(seatLimit({ plan: "empresa", live: null })).toBe(10);
expect(seatLimit({ plan: "empresa", live: { planId: "empresa_4_6", pendingPlanId: null } })).toBe(6);
expect(seatLimit({ plan: "empresa", live: { planId: "empresa_4_6", pendingPlanId: "empresa_2_3" } })).toBe(3);
```

Banco, por nome e resultado:
  - `Individual não cria a 2ª`: `{ ok: false, code: "BILLING_SEATS_FULL", field: "1" }` e 1 ativa.
  - `reativar também respeita o limite`: mesmo erro.
  - `duas criações juntas na última vaga`: `Promise.all` com um `ok: true` e um `BILLING_SEATS_FULL`.
  - `conta com 4 ativas no limite 3`: as 4 seguem ativas e a 5ª é recusada.
  - `setFreePlanAction`: cobrança desligada muda para `empresa`; ligada devolve `BILLING_UNAVAILABLE`; ligada com cortesia muda; voltar a `individual` com 2 ativas devolve `BILLING_SEATS_EXCEED`; gerente recebe `FORBIDDEN`.

- [ ] **Step 2:** `npx vitest run tests/unit/billing-seats.test.ts tests/db/billing-seats.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. `assertSeatAvailable` trava a linha do `tenants` com `for update` antes de contar. Remover `upgradePlanIfTeam` e trocar, em `tenant-features.test.ts`, os dois testes de "vira Empresa" pelo novo comportamento.
- [ ] **Step 4:** Mensagem do erro: "Seu plano não tem vaga para mais uma pessoa. Veja os planos para aumentar a equipe."
- [ ] **Step 5:** Rodar `npx vitest run`. Corrigir só fixtures que criavam 2ª profissional sem `plan = 'empresa'`.
- [ ] **Step 6:** Commit `feat(equipe): vagas seguem o plano da conta`.

### Task 3: Pacotes no menu, Meu plano e Meu perfil

**Files:**
- Create: `src/features/billing/ui/MyPlan.tsx`, `PlanDetailSheet.tsx`, `ProfilePlanCard.tsx`
- Modify: `src/components/nav/nav-items.ts`, `src/app/(app)/planos/page.tsx`, `src/app/(app)/ajustes/plano/page.tsx`, `src/app/(app)/perfil/page.tsx`, `src/features/settings/summary.tsx`, `src/features/search/catalog.ts`, `src/features/billing/view.ts`, `src/features/salon/FeaturesPanel.tsx`, `src/features/billing/plans.json`
- Test: `tests/unit/nav-items.test.ts`, `tests/unit/billing-plan-ui.test.tsx`, `tests/db/billing-view.test.ts`

**Interfaces:**
- Consumes: `setFreePlanAction` (Tarefa 2).
- Produces: `PlanView.accountPlan: "individual" | "empresa"`, preenchido em todos os estados, inclusive `off`.
- Produces: `MyPlan({ view, returned, choice })`.

- [ ] **Step 1: Testes que falham**

```ts
const owner = navFor("owner", 1);
expect(owner.find((g) => g.group === "negocio")!.items.map((i) => i.label)).toContain("Pacotes");
expect(owner.find((g) => g.group === "conta")!.items.map((i) => i.label)).toEqual(["Ajustes", "Meu plano"]);
expect(navFor("admin", 3).flatMap((g) => g.items).some((i) => i.href === "/ajustes/plano")).toBe(false);
```

Tela: com `state: "off"` e `accountPlan: "individual"` mostra "Individual", "Grátis até 31/12" e "Mudar para Empresa". Com `active`, mostra valor, próxima cobrança e "Cancelar assinatura". Em `/ajustes/plano`, só "Meu plano" acende, não "Ajustes".

- [ ] **Step 2:** `npx vitest run tests/unit/nav-items.test.ts tests/unit/billing-plan-ui.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** Menu: item `/planos` com rótulo "Pacotes", grupo `negocio`, depois de `/servicos`; novo item `/ajustes/plano`, "Meu plano", grupo `conta`. Título da página `/planos`: "Pacotes e promoções".
- [ ] **Step 4:** `/ajustes/plano` deixa de dar 404 com a cobrança desligada e usa `MyPlan` (variação A). Os estados que já existem no `PlanCard` são reaproveitados no topo.
- [ ] **Step 5:** `ProfilePlanCard` no topo de Meu perfil, só para `can(role, "billing.manage")`. Em Recursos, o cartão "Seu plano" ganha "Ver planos".
- [ ] **Step 6:** `autoAgendaAvailable: false` em `plans.json`, com a Agenda automática em "Em breve". Ajustar os testes que assinavam com Agenda.
- [ ] **Step 7:** Rodar testes e typecheck. Conferir em 375 px e 1280 px, claro e escuro, com prints.
- [ ] **Step 8:** Commit `feat(plano): Meu plano, Pacotes em Gestão e plano no perfil`.

### Task 4: Folha de equipe sem vaga

**Files:**
- Create: `src/features/team/SeatUpgradeSheet.tsx`
- Modify: `src/features/team/TeamList.tsx`, `src/features/team/ProfessionalSheet.tsx`
- Test: `tests/unit/seat-upgrade-sheet.test.tsx`, `tests/e2e/equipe.spec.ts`

**Interfaces:**
- Consumes: `BILLING_SEATS_FULL`, `setFreePlanAction`.
- Produces: `SeatUpgradeSheet({ open, onOpenChange, limit, billingOn, onUpgraded })`.

- [ ] **Step 1: Testes que falham.** `limit: 1` mostra "Para ter equipe, mude para o Empresa"; `limit: 3` mostra "Sua equipe está completa" e "Mudar para 4 a 6"; `limit: 10` mostra "Fale com a gente" e nenhum preço. Com `billingOn: false`, confirmar chama `setFreePlanAction({ kind: "empresa" })` e depois `onUpgraded`. Com `true`, leva a `planSheetHref` da faixa.
- [ ] **Step 2:** `npx vitest run tests/unit/seat-upgrade-sheet.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. O nome digitado não se perde: `onUpgraded` repete o cadastro. Gerente vê "Peça para a dona da conta mudar o plano", sem botão.
- [ ] **Step 4:** E2E: conta nova adiciona "Bia", muda para Empresa e a Bia aparece na lista. Esperado: PASS.
- [ ] **Step 5:** Commit e PR 1 em rascunho, com prints.

### Task 5: Primeira cobrança no fim do teste

**Files:**
- Create: `src/features/billing/start-date.ts`
- Modify: `src/features/billing/actions.ts`, `src/features/billing/ui/PlanSheet.tsx`, `src/features/billing/plans.json` (Empresa `sellable: true`)
- Test: `tests/unit/billing-start-date.test.ts`, `tests/db/billing-actions.test.ts`

**Interfaces:**
- Consumes: `countActiveProfessionals`.
- Produces: `trialStartFor(i: { kind: "individual" | "empresa"; autoAgenda: boolean; trialEndsAt: Date; tenantCreatedAt: Date; hadSubscription: boolean; now: Date }): Date | null`
- Produces: `EMPRESA_TRIAL_CUTOFF = new Date("2027-01-01T03:00:00.000Z")`

- [ ] **Step 1: Testes que falham**

```ts
const base = { kind: "individual" as const, autoAgenda: false, hadSubscription: false,
  trialEndsAt: new Date("2027-02-15T12:00:00Z"), tenantCreatedAt: new Date("2027-02-01T12:00:00Z"), now: new Date("2027-02-05T12:00:00Z") };
expect(trialStartFor(base)).toEqual(base.trialEndsAt);
expect(trialStartFor({ ...base, hadSubscription: true })).toBeNull();
expect(trialStartFor({ ...base, autoAgenda: true })).toBeNull();
expect(trialStartFor({ ...base, kind: "empresa" })).toBeNull();
expect(trialStartFor({ ...base, kind: "empresa", tenantCreatedAt: new Date("2026-12-20T12:00:00Z") })).toEqual(base.trialEndsAt);
expect(trialStartFor({ ...base, now: new Date("2027-02-16T12:00:00Z") })).toBeNull();
```

Banco: Individual em teste chama `createPreapproval` com `startAt` igual a `trial_ends_at`; três profissionais sem login no Individual devolvem `BILLING_SEATS_EXCEED` com `"3"`; `hadSubscription` só considera `active`, `past_due` e `canceled`, então uma tentativa abandonada não tira o teste.

- [ ] **Step 2:** `npx vitest run tests/unit/billing-start-date.test.ts tests/db/billing-actions.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar e trocar `teamEmails(...).length` por profissionais ativas em assinar e trocar. `teamEmails` segue só para a cortesia.
- [ ] **Step 4:** A folha mostra "Hoje você paga" e a data da primeira cobrança, vindos do servidor. A escolha do Pix entra na Tarefa 10.
- [ ] **Step 5:** Rodar os testes. Esperado: PASS.
- [ ] **Step 6:** Commit `feat(cobranca): teste só no Individual e primeira cobrança no fim dele`.

### Task 6: Subir com saldo em dias e plano sincronizado

**Files:**
- Create: `src/features/billing/upgrade-credit.ts`
- Modify: `src/features/billing/actions.ts` (`changePlanAction`), `src/features/billing/apply.ts`, `src/features/billing/ui/AdjustPlanSheet.tsx`
- Test: `tests/unit/billing-upgrade-credit.test.ts`, `tests/db/billing-actions.test.ts`, `tests/db/billing-apply.test.ts`

**Interfaces:**
- Consumes: `openCheckout` com `replacesId` e `startAt`, que já existe.
- Produces: `creditDays(i: { paidCents: number; interval: BillingInterval; periodEnd: Date; newCents: number; newInterval: BillingInterval; now: Date }): number`, com mês de 30 dias e ano de 365.

- [ ] **Step 1: Testes que falham**

```ts
const now = new Date("2027-04-01T12:00:00Z"), in275 = new Date(now.getTime() + 275 * 86_400_000);
const base = { paidCents: 39900, interval: "year" as const, periodEnd: in275, newCents: 12990, newInterval: "month" as const, now };
expect(creditDays(base)).toBe(69);
expect(creditDays({ ...base, paidCents: 0 })).toBe(0);
expect(creditDays({ ...base, periodEnd: now })).toBe(0);
```

Banco:
  - Subir devolve `url` e cria a nova linha com `replaces_id`; a antiga e `tenants.plan` não mudam até a confirmação.
  - Durante o teste, sem pagamento aprovado, o saldo é 0 e não há `startAt`.
  - Confirmar a nova cancela a antiga e grava `tenants.plan = 'empresa'`; aplicar o mesmo aviso de novo mantém uma assinatura ativa.
  - `settlePendingChange` para Individual grava `tenants.plan = 'individual'`.

- [ ] **Step 2:** Rodar os três arquivos. Esperado: FAIL.
- [ ] **Step 3:** `paidCents` é o último pagamento `approved` do período atual, ou 0. O saldo nunca passa do valor pago. Trocar o ramo `amountCents > s.amountCents`, que hoje só muda o valor, por `openCheckout`. `AdjustPlanSheet` segue para a `url` quando ela vier.
- [ ] **Step 4:** Na mesma transação que ativa, gravar `tenants.plan = getPlan(planId).kind`.
- [ ] **Step 5:** Rodar os testes. Esperado: PASS.
- [ ] **Step 6:** No ambiente de teste do Mercado Pago, com contas de teste, conferir os dois itens "A confirmar" do design e guardar a evidência em `docs/superpowers/evidencias/liberacao-planos/`. Se a data futura não segurar a cobrança, parar e avisar o Fernando.
- [ ] **Step 7:** Commit e PR 2 em rascunho.

### Task 7: Contratar do site até o pagamento

**Files:**
- Modify: `src/app/entrar/route.ts`, `src/features/onboarding/EntryFlow.tsx`, `src/features/billing/site-choice.ts`, `site/public/index.html`, `site/public/js/planos.js`, `scripts/site-planos.mjs`, `src/features/billing/plans.json` (Empresa `available: true`)
- Test: `tests/unit/entrar-route.test.ts` (criar), `tests/unit/site-planos.test.ts`, `tests/e2e/primeiro-acesso.spec.ts`

**Interfaces:** Consumes: `/ajustes/plano?plano=&ia=&periodo=` abrindo a folha (Tarefas 3 e 5).

- [ ] **Step 1: Testes que falham.** Conta nova com cookie `individual.a.0`: `/entrar` vai a `/primeiro-acesso` e não apaga o cookie. Entrada concluída: vai a `/ajustes/plano?plano=individual&ia=0&periodo=a` e apaga o cookie. Cookie `xyz.m.0`: vai a `/agenda`. Convite continua vencendo a escolha.
- [ ] **Step 2:** `npx vitest run tests/unit/entrar-route.test.ts tests/unit/site-planos.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** `/entrar` só apaga o cookie quando usa a escolha. `EntryFlow`, ao terminar, navega para `/entrar` com `window.location.replace`. A escolha vale também com a cobrança desligada, porque Meu plano já abre.
- [ ] **Step 4:** No site, `<dialog>` nativo ao clicar em "Contratar" com Mensal marcado: título "Quer pagar menos no anual?", texto "No anual você paga 10 meses e usa 12.", botões "Quero o anual" e "Continuar no mensal". Economia preenchida pelo gerador (`data-price="<id>.save"`). Não aparece com `launchFree: true`. Sem JavaScript, o link funciona como hoje.
- [ ] **Step 5:** `node scripts/site-planos.mjs --check` e os testes. Esperado: PASS.
- [ ] **Step 6:** Trocar o texto do site para "14 dias grátis no Individual" só no bloco que aparece com `launchFree: false`.
- [ ] **Step 7:** Commit e PR 4 em rascunho. Conferir antes se o PR 458, que também mexe no site, já foi juntado.

### Task 8: Teste uma vez por e-mail

**Files:**
- Create: próxima migration livre (`>= 0149`, conferir main e PRs abertos), `src/features/billing/trial-history.ts`
- Modify: `src/features/salon/delete-account.ts`, `src/features/team/invite-accept.ts` (onde a conta nasce), `src/db/schema.ts`
- Test: `tests/db/trial-history.test.ts`

**Interfaces:**
- Produces: tabela `trial_history (email_hash text primary key, used_at timestamptz not null default now())`, sem acesso para o papel do app.
- Produces: `emailHash(email: string, secret: string): string` (HMAC-SHA256 do e-mail sem espaços e em minúsculas).

- [ ] **Step 1: Testes que falham.** Excluir a conta grava o código de `Dona@Teste.local `; criar outra com `dona@teste.local` nasce com `trial_ends_at <= now()`; e-mail inédito ganha 14 dias; antes de 14/01/2027, todo mundo mantém o corte de lançamento; o e-mail em texto não aparece na tabela.
- [ ] **Step 2:** `npx vitest run tests/db/trial-history.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar na mesma transação da exclusão. Usar o segredo `BETTER_AUTH_SECRET`, só no servidor. Quem volta sem teste vê "Escolha um plano para começar".
- [ ] **Step 4:** Rodar todos os testes, lint e typecheck. Esperado: PASS.
- [ ] **Step 5:** Commit e PR 5. Migration em produção só com OK do Fernando.

### Task 9: Cobrança por Pix no servidor

Executar depois da Tarefa 6.

**Files:**
- Create: `src/features/billing/pix-period.ts`, `src/features/billing/pix-charge.ts`, `src/features/billing/pix-apply.ts`, `src/features/billing/pix-actions.ts`
- Modify: `src/features/billing/webhook.ts`, `src/features/billing/sync-run.ts`, `src/features/billing/actions.ts`
- Test: `tests/unit/billing-pix-period.test.ts`, `tests/db/billing-pix.test.ts`, `tests/db/billing-webhook.test.ts`, `tests/db/billing-sync.test.ts`

**Interfaces:**
- Consumes: `priceCents(plan, interval, "pix")`, `autoAgendaPriceCents(id, interval, "pix")`, `creditDays` (Tarefa 6), `trialStartFor` (Tarefa 5), `createMercadoPago().createPix/getPayment` com `MP_BILLING_ACCESS_TOKEN`.
- Produces: `addPeriod(from: Date, interval: BillingInterval): Date` (dia do mês em São Paulo; 31/01 + 1 mês = último dia de fevereiro).
- Produces: `pixPeriodEnd(i: { now: Date; startsAt: Date | null; interval: BillingInterval }): Date`, que soma a partir do maior entre `now` e `startsAt`.
- Produces: `startPixAction(input: { planId: unknown; interval: unknown; autoAgenda: unknown }): Promise<ActionResult<PixCharge>>`, para contratar e subir.
- Produces: `renewPixAction(): Promise<ActionResult<PixCharge>>` e `checkPixAction(input: { paymentId: unknown }): Promise<ActionResult<{ status: "pending" | "approved" | "expired"; validUntil: string | null }>>`.
- Produces: `type PixCharge = { paymentId: string; amountCents: number; qr: string; qrBase64: string | null; expiresAt: string; validUntil: string }`.
- Produces: `applyPixOrder(db: Db, order: MpPayment, now: Date): Promise<{ applied: Applied; tenantId?: string; cancelOldMpId?: string }>`.

**Como guardar:** primeira compra cria `billing_subscriptions` `pending` com `payment_method = 'pix'` e sem `mp_preapproval_id`. Cada Pix é uma linha `pending` em `billing_payments`, com `mp_payment_id` = id da order e `external_reference` = id dessa linha, gerado antes da chamada. Renovação usa a assinatura atual. Não precisa de migration.

- [ ] **Step 1: Testes que falham**

```ts
expect(priceCents(getPlan("individual")!, "month", "pix")).toBe(3790);
expect(priceCents(getPlan("empresa_2_3")!, "month", "pix")).toBe(12340);
const now = new Date("2027-02-01T12:00:00Z"), trialEnd = new Date("2027-02-15T12:00:00Z");
expect(pixPeriodEnd({ now, startsAt: null, interval: "month" })).toEqual(new Date("2027-03-01T12:00:00Z"));
expect(pixPeriodEnd({ now, startsAt: trialEnd, interval: "month" })).toEqual(new Date("2027-03-15T12:00:00Z"));
expect(addPeriod(new Date("2027-01-31T12:00:00Z"), "month")).toEqual(new Date("2027-02-28T12:00:00Z"));
```

Banco, por nome e resultado:
  - `gerar não libera`: depois de `startPixAction`, `tenants.plan` e a assinatura vigente não mudam.
  - `dois cliques`: `Promise.all` devolve o mesmo `paymentId` e há uma linha `pending`.
  - `aprovado libera uma vez`: aplicar a mesma order duas vezes estende `current_period_end` uma vez só e grava `tenants.plan`.
  - `valor, moeda ou referência diferente`: `ignored`, nada muda.
  - `renovar antes`: com fim em 15/03 e pagamento em 10/03, o fim vira 15/04.
  - `renovar na tolerância`: com fim em 15/03 e pagamento em 17/03, o fim vira 15/04.
  - `renovar cedo demais`: faltando 6 dias, `renewPixAction` devolve `NOT_ALLOWED`; faltando 5, gera.
  - `descida agendada`: o Pix da renovação usa o valor novo em Pix, e a aprovação aplica `pending_change`.
  - `cartão para Pix`: a aprovação cancela a assinatura do cartão (`cancelOldMpId`) e o período pago dela soma.
  - `Pix para cartão`: `createPreapproval` recebe `startAt` igual a `current_period_end`.
  - `cartão com saldo de Pix`: subir pagando no cartão usa `creditDays` com o último pagamento aprovado em Pix.
  - `devolvido`: tira um período do fim; se o resultado já passou, a assinatura vira `canceled` com fim em `now`.
  - `gerente`: recebe `FORBIDDEN` nas três ações. `paymentId` de outra conta devolve `NOT_FOUND`.

- [ ] **Step 2:** `npx vitest run tests/unit/billing-pix-period.test.ts tests/db/billing-pix.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar com a mesma trava `pg_advisory_xact_lock` de `openCheckout`. Pix pendente com menos de 23 h é relido no Mercado Pago e reaproveitado; a validade enviada é de 24 h. Escolha nova marca a pendente como `expired`.
- [ ] **Step 4:** `startPixAction` repete as validações do cartão: `canCheckout`, cortesia, conta encerrada, plano vendável, vagas pelas profissionais ativas e limite de 5 por hora (que também conta renovações).
- [ ] **Step 5:** Webhook aceita o tópico `order`, confere a assinatura, relê a order na API e chama `applyPixOrder`. Testar aviso repetido e assinatura inválida (401).
- [ ] **Step 6:** `runBillingSync` relê os Pix pendentes antes de vencê-los em 24 h. Pago e sem aviso: aplica. Pago depois de a escolha ter sido trocada: ativa se não houver assinatura vigente; se houver, registra o pagamento e o log `billing_pix_orphan_paid`, para devolver à mão.
- [ ] **Step 7:** `cancelSubscriptionAction` já aceita assinatura sem `mp_preapproval_id`; cobrir com teste. `changePlanAction` deixa de exigir `mpPreapprovalId` para agendar descida em Pix.
- [ ] **Step 8:** `npx vitest run` e `npm run typecheck`. Esperado: PASS. Nenhum log com QR, e-mail ou corpo da API.
- [ ] **Step 9:** Commit `feat(cobranca): pagar o plano com Pix`.

### Task 10: Escolher Pix ou cartão em todo contratar

**Files:**
- Create: `src/features/billing/ui/PayMethodChoice.tsx`, `src/features/billing/ui/PixPaySheet.tsx`, `src/components/ui/PixQr.tsx` (extraído de `PayClient.tsx`, sem mudar o visual)
- Modify: `src/features/payments/ui/PayClient.tsx`, `src/features/billing/ui/PlanSheet.tsx`, `AdjustPlanSheet.tsx`, `PlanCard.tsx`, `MyPlan.tsx`, `src/features/team/SeatUpgradeSheet.tsx`, `src/features/billing/view.ts`
- Test: `tests/unit/billing-pay-choice.test.tsx`, `tests/unit/billing-plan-ui.test.tsx`, `tests/db/billing-view.test.ts`

**Interfaces:**
- Consumes: ações da Tarefa 9.
- Produces: `PayMethodChoice({ value, onChange, cardCents, pixCents, interval })`, `PixPaySheet({ charge, onPaid, onUseCard })`.
- Produces: `PlanView.paymentMethod: "card" | "pix" | null` e `PlanView.renewal: { state: "due" | "late"; daysLeft: number; dueAt: string; graceUntil: string } | null`.

- [ ] **Step 1: Testes que falham.** Cartão vem marcado. Com Empresa 2 a 3 mensal, mostra "R$ 129,90" e "R$ 123,40". Pix chama `startPixAction`; cartão chama `startSubscriptionAction` e segue para a `url`. Assinar, subir, aumentar a faixa, renovar e reativar mostram a escolha; descer não mostra. Com a cobrança desligada, a escolha não aparece.
- [ ] **Step 2:** `npx vitest run tests/unit/billing-pay-choice.test.tsx tests/unit/billing-plan-ui.test.tsx`. Esperado: FAIL.
- [ ] **Step 3:** Implementar conforme a prancha. O e-mail do Mercado Pago só aparece no cartão. "Hoje você paga" e "vale até" vêm do servidor.
- [ ] **Step 4:** `PixPaySheet` consulta `checkPixAction` a cada 5 s com a aba visível e para ao vencer, mostrando "Este código venceu" e "Gerar outro". Fechar e voltar reabre o mesmo Pix.
- [ ] **Step 5:** Meu plano no Pix mostra "Vale até 15/03, pago com Pix" e "Passar para o cartão", nunca "Próxima cobrança".
- [ ] **Step 6:** Testes, typecheck e prints em 375 e 1280 px, claro e escuro. O link de pagamento do sinal continua igual.
- [ ] **Step 7:** Commit `feat(plano): Pix ou cartão em todo contratar`.

### Task 11: Aviso 5 dias antes de o Pix vencer

**Files:**
- Create: próxima migration livre (`>= 0149`, antes da Tarefa 8), `src/features/billing/pix-renewal.ts`, `src/features/billing/pix-renewal-notice.ts`, `src/features/billing/pix-renewal-run.ts`, `src/features/shell/RenewalBanner.tsx`
- Modify: `src/db/schema.ts`, `src/worker/index.ts`, `src/app/(app)/layout.tsx`, `src/features/notifications/core.ts`, `src/components/nav/NotificationBell.tsx`
- Test: `tests/unit/billing-pix-renewal.test.ts`, `tests/db/billing-pix-renewal-run.test.ts`, `tests/unit/notifications.test.ts`

**Interfaces:**
- Produces: colunas `pix_warned_for timestamptz` e `pix_due_warned_for timestamptz` em `billing_subscriptions`. Guardam o vencimento já avisado, então cada renovação avisa de novo sem limpeza.
- Produces: `PIX_WARN_DAYS = 5`, `PIX_GRACE_DAYS = 3`.
- Produces: `renewalState(i: { periodEnd: Date; now: Date }): { state: "ok" | "due" | "late" | "ended"; daysLeft: number; graceUntil: Date }`, com dias do calendário de São Paulo.
- Produces: `renewalEmail(i: { daysLeft: number; name: string; planName: string; dueAt: Date; amountCents: number; renewUrl: string }): Omit<Email, "to">` e `renewalPush(daysLeft: number)`.
- Produces: `runPixRenewals(deps: Pick<ClosureDeps, "sendEmail" | "pushTenant">, now?: Date): Promise<{ warned: number; late: number; ended: number; failed: number }>` e `planRenewalAviso(r: PlanView["renewal"]): Aviso[]`, com id `"plan-renewal"`. `pushTenant` passa a aceitar também o retorno de `renewalPush`.

- [ ] **Step 1: Testes que falham**

```ts
const periodEnd = new Date("2027-03-15T15:00:00Z");
const at = (d: string) => renewalState({ periodEnd, now: new Date(d) });
expect(at("2027-03-09T15:00:00Z").state).toBe("ok");
expect(at("2027-03-10T03:30:00Z")).toMatchObject({ state: "due", daysLeft: 5 });
expect(at("2027-03-15T12:00:00Z")).toMatchObject({ state: "due", daysLeft: 0 });
expect(at("2027-03-16T15:00:00Z").state).toBe("late");
expect(at("2027-03-18T15:00:01Z").state).toBe("ended");
```

Textos: assunto "Seu plano vence em 5 dias" e "Seu plano vence hoje"; faixa "Seu plano vence em 5 dias.", "Seu plano vence amanhã.", "Seu plano vence hoje." e "Seu plano venceu. Renove até 18/03."; botão "Renovar". O valor no e-mail é o do Pix.

Banco, por nome e resultado:
  - `avisa uma vez`: duas rodadas juntas mandam um e-mail e uma notificação, só para a dona.
  - `renovou, avisa no próximo`: depois de pagar, volta a avisar 5 dias antes do novo fim.
  - `nada saiu`: se e-mail e notificação falham, a marca volta atrás e a próxima rodada tenta de novo.
  - `worker parado`: ligado faltando 2 dias, manda o aviso com "2 dias", não com 5.
  - `cartão, cancelada, cortesia e conta de teste`: não recebem.
  - `venceu`: vira `past_due` e o app segue liberado; passados 3 dias, vira `canceled` e o `runAccountClosure` da mesma rodada põe em só consulta.
  - `cancelada pela dona`: vira `canceled` no fim do período, sem tolerância.
  - `Pix pago e ainda não avisado`: antes de encerrar, relê o Pix pendente no Mercado Pago.

- [ ] **Step 2:** `npx vitest run tests/unit/billing-pix-renewal.test.ts tests/db/billing-pix-renewal-run.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Implementar. `daysLeft: 0` dá o texto do dia do vencimento. Reservar a marca antes de enviar, como em `runAccountClosure`. No worker, rodar na fila `CLOSURE_QUEUE`, antes de `runAccountClosure`.
- [ ] **Step 4:** O pagamento aprovado em `applyPixOrder` devolve `past_due` para `active`. `notifyBillingPastDue`, que fala de cartão, não é chamado no Pix.
- [ ] **Step 5:** Faixa em todas as telas e aviso no sino, só para `can(role, "billing.manage")`, com link `/ajustes/plano?renovar=1`, que abre a renovação. O aviso conta no número do sino e não some ao marcar mensagens como lidas.
- [ ] **Step 6:** Rodar tudo. Prints da faixa, do sino e do e-mail no claro e no escuro.
- [ ] **Step 7:** No ambiente de teste do Mercado Pago, pagar um Pix de plano, conferir o aviso `order` e guardar a evidência.
- [ ] **Step 8:** Commit e PR 3 em rascunho. Migration em produção só com OK do Fernando.

### Task R: Recebimento no painel (desenho em 17/12, aguarda OK para programar)

Prancha: `Projetos/bubbly/prancha-recebimento-admin.html`. Entra antes de ligar a cobrança; não depende das Entregas 2 e 3.

**Files:**
- Create: migration `billing_receiver` (uma linha: conta MP, nome, final, acesso e renovação cifrados com a mesma rotina dos salões, `connected_at`, `last_error`), `src/features/billing/receiver.ts`, `src/app/admin/recebimento/page.tsx`, rota de retorno do OAuth do painel
- Modify: `src/features/billing/mercadopago-billing.ts` (token vem de `receiver.ts`; a variável `MP_BILLING_ACCESS_TOKEN` vira reserva), menu do painel, `src/features/admin/audit.ts` (ações `billing_receiver_connected` e `billing_receiver_changed`)
- Test: `tests/unit/billing-receiver.test.ts`, `tests/db/billing-receiver.test.ts`

**Regras:**
- Conectar por login do Mercado Pago (OAuth, `oauth-state.ts` como nos salões). Nenhum token digitado na tela.
- Sem conta conectada vale a variável, como hoje.
- Conectar e trocar pedem o código do autenticador do painel e gravam no histórico de segurança.
- Troca recusada enquanto houver assinatura no cartão (`mp_preapproval_id` ativo) ligada à conta atual: cada uma pertence à conta em que nasceu. O Pix passa à conta nova na próxima cobrança.
- Renovação do acesso antes de vencer (180 dias); recusa (401/403) grava `last_error`, mostra faixa no painel e manda notificação ao admin.

- [ ] **Step 1:** OK do Fernando na prancha.
- [ ] **Step 2:** Testes que falham: sem linha usa a variável; com linha usa o token salvo; troca com preapproval ativo devolve `BILLING_RECEIVER_LOCKED`; 401 grava `last_error`.
- [ ] **Step 3:** Implementar. Migration em produção só com OK do Fernando.
- [ ] **Step 4:** No ambiente de teste do Mercado Pago, conectar uma conta de teste e criar uma assinatura por ela. Commit e PR em rascunho.

## Antes de ligar a cobrança

- [ ] Fernando marca o evento de Orders na aplicação "Bubbly Assinaturas", no painel do Mercado Pago.

- [ ] Reality Checker percorre: conta nova pelo site, teste do Individual, equipe até o limite, subir, descer, cancelar e voltar, no cartão e no Pix, e renovar o Pix antes e depois de vencer.
- [ ] Atualizar `docs/modulos/assinatura.md`, `docs/modulos/equipe.md` e a decisão de preços de 07/12.
- [ ] Conferir em produção quantas contas já têm 2 ou mais profissionais e avisar o Fernando do número.
- [ ] OK do Fernando para `launchFree: false` e `BILLING_ENABLED=true`.
