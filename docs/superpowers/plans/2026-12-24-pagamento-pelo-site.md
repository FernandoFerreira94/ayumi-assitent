# Pagamento pelo site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Todo "Contratar" e todo aviso de fim de teste levam a `/assinar`, onde o cartão é cadastrado já no período grátis e a primeira cobrança só acontece quando ele termina.

**Architecture:** Uma página pública `/assinar`, fora do layout do app, decide o que mostrar por uma função pura de estado. Uma chave nova abre só o caminho do pagamento; `BILLING_ENABLED` segue governando limites e pós-teste. As ações de cobrança existentes são reaproveitadas, com data de início e plano da conta sincronizado na ativação.

**Tech Stack:** Next.js 16 App Router, React 19, Drizzle/Postgres, Mercado Pago (`/preapproval`), vitest, Playwright.

**Spec:** `2026-12-24-pagamento-pelo-site-design.md` (copiar spec e plano para `docs/superpowers/` no primeiro commit).

## Global Constraints

- Repositório `ayumi-assitent`, worktree próprio `Projetos/ayumi-pagamento-site`, branch `claude/pagamento-pelo-site`. Base: `main` com o PR 512 juntado; se ele ainda estiver aberto, base `origin/claude/ios-sem-preco` e PR empilhado.
- Preço só de `src/features/billing/plans.json`, em centavos inteiros. Valor e plano nunca vêm do navegador sem validação no servidor.
- `BILLING_ENABLED` e `BILLING_CHECKOUT_ENABLED` entram desligadas. Ligar em produção, juntar PR e usar conta real do Mercado Pago dependem de OK direto do Fernando.
- Sem migration e sem dependência nova.
- Primeira cobrança de quem está no teste: `trial_ends_at` + 1 ms. Para as contas atuais, `2027-01-08T03:00:00.000Z`.
- Em aplicativo de loja (`BubblyApp/` no user agent) nunca aparece botão ou link para `/assinar`. iPhone também não mostra preço nem convite. Texto do Android, exato: "Assine pelo nosso site."
- Empresa continua `sellable: false` e `available: false` no `plans.json`.
- Textos em português simples, alvo de toque de 44 px, componentes e tokens que já existem no app. Skills `webcode-*` na página nova.
- Testes de banco só no banco de teste (`assertTestDatabase`). Execução local, em Sonnet. Medir a memória livre antes de rodar a suíte completa.

## Review Focus

1. A pessoa abre o Mercado Pago e desiste: "Meu plano" não pode ficar 24 h em "Confirmando o pagamento…"; mostra "Cadastro não concluído" e o caminho para continuar (Tarefas 5 e 6).
2. O teste acaba entre abrir a página e tocar em pagar, ou faltam segundos para acabar: a data enviada nunca fica no passado e a tela diz "hoje" (Tarefa 3).
3. Confirma o e-mail em outro navegador, sem o cookie da escolha: ainda chega a `/assinar` com o plano certo (Tarefa 4).
4. Conta Empresa com 2 ou mais pessoas escolhe Individual: nada é cobrado, ninguém é desativado e a tela explica (Tarefa 7).
5. Cancela ainda no período grátis, já com cartão: usa até o fim do teste e não é cobrada (Tarefa 3).

## Mapa de arquivos

| Arquivo | Papel |
|---|---|
| `scripts/mp-assinatura-data.mjs` (novo) | prova da data de início com conta de teste |
| `src/features/billing/flags.ts`, `tenant-flag.ts` | chave do cadastro |
| `src/features/billing/first-charge.ts` (novo) | data da primeira cobrança |
| `src/features/billing/buyable.ts` (novo) | que planos cada conta pode pagar |
| `src/features/billing/pay-state.ts` (novo) | estado da página, função pura |
| `src/app/assinar/page.tsx`, `src/features/billing/ui/PayPage.tsx`, `PayForm.tsx`, `ManageSubscription.tsx` (novos) | página |
| `src/features/billing/site-choice.ts`, `src/proxy.ts`, `src/app/entrar/route.ts`, `src/app/login/LoginForm.tsx` | ida e volta do login |
| `src/features/billing/ui/{MyPlan,PlanCard,PlanDetailSheet,ReadOnlyCard,StorePlan}.tsx` | Meu plano sem troca |
| `src/features/shell/TopBanner.tsx`, `src/features/billing/closure-run.ts` | avisos |
| `site/public/{index,barbearia}.html`, `scripts/site-planos.mjs` | Contratar |

---

### Task 1: Provar a data de início no Mercado Pago

**Files:**
- Create: `scripts/mp-assinatura-data.mjs`

**Interfaces:**
- Produces: resposta "sim/não" para "`start_date` futura não cobra antes", anotada na spec. Só a liberação (Tarefa 9) depende dela; as Tarefas 2 a 8 seguem em paralelo.

- [ ] **Step 1: Escrever o script.** Uso: `node --env-file=.env.local scripts/mp-assinatura-data.mjs criar <email-do-comprador-de-teste>` e `... ler <id>`. Lê só `MP_TEST_ACCESS_TOKEN` (sai com erro se faltar; nunca lê `MP_BILLING_ACCESS_TOKEN`). `criar` faz `POST /preapproval` com o mesmo corpo de `createMercadoPagoBilling().createPreapproval`, `transaction_amount` "39.90", mensal, `start_date` = agora + 3 dias, e imprime `id` e `init_point`. `ler` imprime `status`, `next_payment_date`, `auto_recurring.start_date` e as cobranças de `GET /authorized_payments/search?preapproval_id=<id>`. Não imprime token nem e-mail.
- [ ] **Step 2: Rodar `criar`.** Esperado: `id` e `init_point`. Precisa das credenciais de teste do Fernando no `.env.local`.
- [ ] **Step 3: Fernando paga no `init_point`** com o comprador e o cartão de teste.
- [ ] **Step 4: Rodar `ler`** logo depois e de novo após 24 h. Passa se `status` = `authorized`, `next_payment_date` cai no dia de `start_date` e não há cobrança com pagamento de R$ 39,90.
- [ ] **Step 5: Se falhar,** repetir com `auto_recurring.free_trial: { frequency: 3, frequency_type: "days" }` no lugar de `start_date`. Se esse passar, trocar só o corpo em `mercadopago-billing.ts` (dias arredondados para cima, mínimo 1). Se os dois falharem, parar e avisar o Fernando: o cadastro só abre em 08/01.
- [ ] **Step 6: Anotar o resultado** na seção "Risco aberto" da spec e fazer commit: `chore(planos): prova da data da primeira cobrança no Mercado Pago`.

### Task 2: Chave do cadastro separada

**Files:**
- Modify: `src/features/billing/flags.ts`, `tenant-flag.ts`, `view.ts`, `webhook.ts`, `actions.ts`, `src/worker/index.ts`, `src/features/admin/queries.ts`, `src/features/settings/summary.tsx`
- Test: `tests/unit/billing-plans.test.ts`, `tests/db/billing-actions.test.ts`, `tests/db/billing-webhook.test.ts`, `tests/db/billing-view.test.ts`

**Interfaces:**
- Produces: `checkoutOpen(env?: Env): boolean` em `flags.ts`; `checkoutOpenFor(tenantId: string, env?: Env): Promise<boolean>` em `tenant-flag.ts` (chave ou conta de teste). `canCheckout(tenantId)` mantém a assinatura.

- [ ] **Step 1: Testes que falham**

```ts
// unit
expect(checkoutOpen({})).toBe(false);
expect(checkoutOpen({ BILLING_CHECKOUT_ENABLED: "true" })).toBe(true);
expect(checkoutOpen({ BILLING_CHECKOUT_ENABLED: "1" })).toBe(false);
expect(checkoutOpen({ BILLING_ENABLED: "true" })).toBe(true);
expect(billingEnabled({ BILLING_CHECKOUT_ENABLED: "true" })).toBe(false);
// db, só BILLING_CHECKOUT_ENABLED=true
expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
expect((await view.loadPlanView(T, "dona@teste.local")).state).toBe("trial"); // conta sem assinatura
expect(webhookResult.result).toBe("activated"); // aviso de preapproval autorizada
```

- [ ] **Step 2: Rodar** `npx vitest run tests/unit/billing-plans.test.ts tests/db/billing-actions.test.ts tests/db/billing-webhook.test.ts tests/db/billing-view.test.ts`. Esperado: falham por `checkoutOpen` inexistente.
- [ ] **Step 3: Implementar.** `checkoutOpen` = `billingEnabled(env) || env.BILLING_CHECKOUT_ENABLED === "true"`. Trocar `billingEnabled` por `checkoutOpen` em: `canCheckout`, `loadPlanView`, `handleBillingWebhook`, fila `BILLING_QUEUE` do worker e `BILLING_LIVE` do admin. Trocar `billingEnabledFor` por `checkoutOpenFor` em `cancelSubscriptionAction`, `acceptRetentionOfferAction`, `syncMySubscriptionAction` e `summary.tsx`. **Não trocar** em: `CLOSURE_QUEUE`, `wa-allowance.ts`, `(app)/layout.tsx`, `conta-encerrada`, `restartAccountAction`, `courtesy-core.ts`, `equipe/page.tsx`.
- [ ] **Step 4: Rodar os mesmos testes** e `tests/db/billing-closure-run.test.ts`. Esperado: passam.
- [ ] **Step 5: Commit** `feat(planos): chave própria para o cadastro do pagamento`.

### Task 3: Primeira cobrança no fim do teste

**Files:**
- Create: `src/features/billing/first-charge.ts`
- Modify: `src/features/billing/actions.ts`, `apply.ts`, `view.ts`, `ui/PlanCard.tsx`
- Test: `tests/unit/billing-first-charge.test.ts`, `tests/db/billing-actions.test.ts`, `tests/db/billing-apply.test.ts`

**Interfaces:**
- Produces: `firstChargeAt(trialEndsAt: Date, now: Date): Date | null` (null = cobra na hora). `PlanView.trialEndsAt` passa a vir preenchido em todo estado enquanto o teste está ativo.

- [ ] **Step 1: Testes que falham**

```ts
const end = LAUNCH_TRIAL_END;
expect(firstChargeAt(end, new Date("2026-12-26T12:00:00Z"))!.toISOString()).toBe("2027-01-08T03:00:00.000Z");
// faltam 30 s: folga de 10 min, nunca no passado
expect(firstChargeAt(end, new Date("2027-01-08T02:59:30Z"))!.toISOString()).toBe("2027-01-08T03:09:30.000Z");
expect(firstChargeAt(end, new Date("2027-01-08T03:00:00Z"))).toBeNull();
// db: assinar no teste
expect(gw.createPreapproval).toHaveBeenCalledWith(expect.objectContaining({ startAt: new Date("2027-01-08T03:00:00.000Z") }));
// db: teste vencido
expect(gw.createPreapproval.mock.calls[0][0].startAt).toBeUndefined();
// db apply: autorizada no teste, MP devolve nextPaymentAt null ou anterior ao fim do teste
expect(sub.current_period_end.toISOString()).toBe("2027-01-08T03:00:00.000Z");
// db: cancelar em seguida
expect(r).toMatchObject({ ok: true, data: { usableUntil: "2027-01-08T03:00:00.000Z" } });
```

Nos testes de banco, fixar `trial_ends_at` por SQL e usar `vi.setSystemTime`.

- [ ] **Step 2: Rodar os três arquivos.** Esperado: falham.
- [ ] **Step 3: Implementar.** `startSubscriptionAction` lê `trial_ends_at` do tenant e passa `startAt: firstChargeAt(...) ?? undefined` ao `openCheckout`. Em `applyPreapproval`, ao ativar **e** no ramo `next === sub.status` de assinatura ativa, com teste ativo, `nextPaymentAt` e `currentPeriodEnd` = o maior entre `mp.nextPaymentAt` e `firstChargeAt`; cortesia em curso continua não mexendo na data.
- [ ] **Step 4: `PlanCard` ativo com teste em curso** mostra a linha "Primeira cobrança" no lugar de "Próxima cobrança". Teste em `tests/unit/billing-plan-ui.test.tsx`: `getByText("Primeira cobrança")` com 08/01.
- [ ] **Step 5: Rodar os testes.** Esperado: passam, inclusive `tests/db/billing-courtesy.test.ts` e `billing-sync.test.ts`.
- [ ] **Step 6: Commit** `fix(planos): assinar no teste só cobra quando ele termina`.

### Task 4: Ida e volta do login com o plano escolhido

**Files:**
- Modify: `src/features/billing/site-choice.ts`, `src/proxy.ts`, `src/app/entrar/route.ts`, `src/app/login/LoginForm.tsx`, `src/features/install/android-gate.ts`, `src/features/native/well-known.ts`
- Test: `tests/unit/site-plan-choice.test.ts`, `tests/unit/native-well-known.test.ts`, teste existente de `shouldOfferStore`, `tests/e2e/android-loja.spec.ts`

**Interfaces:**
- Produces: `payHref(c?: SiteChoice): string` ("/assinar" sem escolha), `loginHref(c: SiteChoice): string`, `afterLoginTarget(o: { landing: string; stop: string | null; choice: SiteChoice | null; canPay: boolean }): string`. `planSheetHref` é removida.
- Nesta tarefa o proxy só libera o caminho; a página nasce na Tarefa 5.

- [ ] **Step 1: Testes que falham**

```ts
const c = { planId: "individual", interval: "year", autoAgenda: false } as const;
expect(payHref(c)).toBe("/assinar?plano=individual&ia=0&periodo=a");
expect(payHref()).toBe("/assinar");
expect(loginHref(c)).toBe("/login?plano=individual&ia=0&periodo=a");
const t = (o = {}) => afterLoginTarget({ landing: "/agenda", stop: null, choice: c, canPay: true, ...o });
expect(t()).toBe("/assinar?plano=individual&ia=0&periodo=a");
expect(t({ stop: "/primeiro-acesso" })).toBe("/assinar?plano=individual&ia=0&periodo=a"); // paga antes da entrada
expect(t({ stop: "/sem-acesso" })).toBe("/sem-acesso");
expect(t({ canPay: false, stop: "/primeiro-acesso" })).toBe("/primeiro-acesso");
expect(t({ choice: null })).toBe("/agenda");
expect(t({ landing: "/admin" })).toBe("/admin");
expect(shouldOfferStore({ userAgent: ANDROID, params: { plano: "individual" }, hasInvite: false })).toBe(false);
expect(appleAppSiteAssociation("ABCDE12345")!.applinks.details[0].components.slice(0, 2)).toEqual([
  { "/": "/api/*", exclude: true }, { "/": "/assinar*", exclude: true },
]);
```

- [ ] **Step 2: Rodar.** Esperado: falham.
- [ ] **Step 3: Implementar.** `/assinar` entra em `PUBLIC_PATHS`. Em `/entrar`, `canPay = checkoutOpen() && !isNativeShell(user-agent)`; convite continua primeiro. No `LoginForm`, quando a URL traz `plano`, o retorno da confirmação de e-mail é `/login?confirmado=1` mais `plano`, `ia` e `periodo` (o proxy regrava o cookie em qualquer navegador). `plano` entra em `FORM_PARAMS`.
- [ ] **Step 4: Teste do `LoginForm`:** com `?plano=individual&ia=0&periodo=m`, `signUp.email` recebe `callbackURL: "/login?confirmado=1&plano=individual&ia=0&periodo=m"`; sem plano, `"/login?confirmado=1"`.
- [ ] **Step 5: Atualizar `android-loja.spec.ts`:** "Contratar" no Android abre direto o formulário, sem "Continuar pelo navegador", com o cookie gravado.
- [ ] **Step 6: Rodar os testes e fazer commit** `feat(planos): login devolve à página de pagamento com o plano escolhido`.

### Task 5: Página `/assinar`

**Files:**
- Create: `src/features/billing/pay-state.ts`, `src/app/assinar/page.tsx`, `src/features/billing/ui/PayPage.tsx`, `PayForm.tsx`, `ManageSubscription.tsx`
- Modify: `src/features/billing/actions.ts` (`backUrl`, recusa em app), `plans.ts` (recebe `totalCents` de `PlanSheet.tsx`; atualizar os imports de `AdjustPlanSheet` e `ReadOnlyCard`)
- Test: `tests/unit/billing-pay-state.test.ts`, `tests/unit/pay-page.test.tsx`, `tests/db/billing-actions.test.ts`, `tests/e2e/assinar.spec.ts`

**Interfaces:**
- Consumes: `checkoutOpen`, `checkoutOpenFor`, `firstChargeAt`, `payHref`, `loginHref`, `canAs(me, "billing.manage")`, `loadPlanView`.
- Produces:

```ts
export type PayState =
  | "app" | "visitor" | "not_owner" | "closed" | "soon" | "courtesy"
  | "choose" | "confirming" | "active" | "past_due";
export function payState(i: {
  native: boolean; logged: boolean; owner: boolean; accountClosed: boolean;
  open: boolean; returned: boolean; view: PlanView["state"] | null;
}): PayState;
```

Precedência: `app` > `visitor` > `not_owner` > `closed` (conta encerrada) > `soon` (chave desligada) > `courtesy` > estado do plano. `pending` ou `read_only` com `returned` = `confirming`; sem `returned` = `choose`. `active` com `cancelAtPeriodEnd` continua `active` (a tela mostra até quando vale).

- [ ] **Step 1: Prancha** em `Projetos/bubbly/prancha-assinar.html`, celular e desktop, com visitante, escolher, voltou do pagamento, já assina e aberta no aplicativo. Enviar ao Fernando. Os Steps 2 a 5 seguem sem esperar; o visual final (Step 6) espera o OK.
- [ ] **Step 2: Testes que falham de `payState`:** uma asserção por estado, mais as três precedências `native+logged → "app"`, `!logged+!open → "visitor"`, `pending+!returned → "choose"`.
- [ ] **Step 3: Implementar `payState`** e rodar `npx vitest run tests/unit/billing-pay-state.test.ts`. Esperado: passa.
- [ ] **Step 4: Testes que falham da ação e da tela**

```ts
// ação: user-agent com "BubblyApp/1.0" (mock de next/headers)
expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
expect(call.backUrl).toBe("https://app.bubbly.app.br/assinar?voltou=1");
// PayPage
visitor:  link "Criar conta ou entrar" → "/login?plano=individual&ia=0&periodo=m"
choose no teste: texto "Primeira cobrança em 08/01/2027" e "Hoje você não paga nada."; botão "Cadastrar cartão"
choose sem teste: texto "Primeira cobrança hoje"; botão "Pagar com cartão"
app:      sem link, sem botão de pagar e sem "R$"
soon:     "O Bubbly está grátis. O cadastro do pagamento abre em breve."
confirming: PlanConfirming com poll; depois de ativar, link "Ir para o Bubbly" → "/agenda"
active:   "Mudar para anual" (só mensal), "Ajustar plano" e link "Ver meu plano" → "/ajustes/plano"
```

- [ ] **Step 5: Implementar.** `page.tsx` monta os dados no servidor (`findMembership`, sem redirecionar visitante) e passa a `PayPage`. `PayForm` traz de `PlanSheet` a escolha de plano, período, e-mail do Mercado Pago e o envio por `startSubscriptionAction`. `ManageSubscription` recebe `switchToYearlyAction` e `AdjustPlanSheet` de `PlanCard`. `PayPage` usa `useNativeShell(native)`, porque no Android o servidor pode não ver o `BubblyApp/`. `startSubscriptionAction`, `switchToYearlyAction` e `changePlanAction` recusam `BubblyApp/`. `metadata`: título "Assinar", `robots: { index: false }`.
- [ ] **Step 6: Aplicar o visual aprovado** e revisar com `webcode-design-review` em 375 px e 1280 px, claro e escuro.
- [ ] **Step 7: e2e `assinar.spec.ts`** (CI sem chaves): visitante vê plano e vai ao login com o plano na URL; com user agent `BubblyApp/1.0` não há "R$" nem link para pagar; logado com a chave desligada vê o texto de `soon`.
- [ ] **Step 8: Rodar tudo da tarefa e fazer commit** `feat(planos): página de pagamento em /assinar`.

### Task 6: Meu plano sem troca e avisos para `/assinar`

**Files:**
- Modify: `ui/MyPlan.tsx`, `ui/PlanCard.tsx`, `ui/PlanDetailSheet.tsx`, `ui/ReadOnlyCard.tsx`, `ui/StorePlan.tsx`, `src/app/(app)/ajustes/plano/page.tsx`, `src/features/shell/TopBanner.tsx`, `src/features/billing/closure-run.ts`, `src/features/suporte-ia/guia/bubbly.ts`, `docs/modulos/assinatura.md`
- Delete: `ui/PlanSheet.tsx`
- Test: `tests/unit/my-plan.test.tsx`, `store-plan.test.tsx`, `billing-plan-ui.test.tsx`, `ios-store-texts.test.tsx`, `tests/db/billing-closure-run.test.ts`

**Interfaces:**
- Consumes: `payHref`, `useNativeShell`, `useIosStoreApp`.
- Produces: `MyPlan({ view, iosStore, native, checkoutOpen })`; `StorePlan({ view, android })`.

- [ ] **Step 1: Testes que falham**

```ts
// navegador, em qualquer estado
expect(screen.queryByRole("button", { name: /Mudar para|Ajustar plano|Escolher plano/ })).toBeNull();
// navegador, teste ou sem plano, checkoutOpen: link "Cadastrar pagamento" → "/assinar"
// navegador, estado off e checkoutOpen=false: nenhum link para /assinar
// pendente sem voltar do MP: "Cadastro do pagamento não concluído" e link "Continuar" → "/assinar"
// active: link "Mudar plano ou período" → "/assinar" e botão "Cancelar assinatura"
// read_only: link "Assinar"/"Reativar" → payHref do plano anterior; exportar e apagar seguem
// app Android: "Assine pelo nosso site." e nenhum link para /assinar nem "R$"
// app iPhone: sem "Assine", sem link, sem "R$"
// TopBanner: navegador → "/assinar" com "Assinar"; nos dois apps → "/ajustes/plano" com "Ver plano"
// e-mail do teste: contém "https://app.bubbly.app.br/assinar" e não contém "/ajustes/plano"
// e-mail dos 90 dias: reativar → /assinar; exportar → /ajustes/plano
```

- [ ] **Step 2: Rodar.** Esperado: falham.
- [ ] **Step 3: Implementar.** `PlanDetailSheet` só informa (sai `canSwitch`). `StorePlan` atende os dois aplicativos e perde a troca grátis. A `page.tsx` deixa de ler `plano/ia/periodo/voltou`. Ajustar ou apagar os testes antigos de troca em Meu plano, sem mexer nos de cancelar.
- [ ] **Step 4: Corrigir o guia da IA de suporte:** "Posso trocar de plano?" passa a responder que a mudança é feita pelo site, na página de pagamento; tirar o passo "Para mudar de plano, toque em…". Atualizar `docs/modulos/assinatura.md` com a página, a chave nova e a regra dos aplicativos.
- [ ] **Step 5: Rodar os testes** e `npm run typecheck && npm run lint`. Esperado: passam.
- [ ] **Step 6: Commit** `feat(planos): Meu plano só informa e leva ao pagamento na web`.

### Task 7: Empresa para quem já está nele e plano sincronizado

**Files:**
- Create: `src/features/billing/buyable.ts`
- Modify: `src/features/billing/actions.ts`, `apply.ts`, `free-plan-action.ts`, `site-choice.ts`, `ui/PayForm.tsx`, `ui/AdjustPlanSheet.tsx`, `src/app/assinar/page.tsx`, `src/features/team/SeatUpgradeSheet.tsx`, `src/app/(app)/equipe/page.tsx`
- Test: `tests/unit/billing-buyable.test.ts`, `tests/unit/seat-upgrade-sheet.test.tsx`, `tests/db/billing-actions.test.ts`, `billing-apply.test.ts`, `billing-seats.test.ts`

**Interfaces:**
- Produces: `canBuy(plan: Plan, accountPlan: "individual" | "empresa"): boolean` (`plan.sellable`, ou faixa Empresa em conta Empresa); `suggestedPlan(accountPlan, team: number): PlanId` (menor faixa que comporta a equipe); `parseSiteChoice(params, accountPlan = "individual")`. O cookie do login segue só com planos à venda; quem é Empresa e entra por `/assinar` recebe `suggestedPlan`.

- [ ] **Step 1: Testes que falham**

```ts
expect(canBuy(getPlan("empresa_2_3")!, "individual")).toBe(false);
expect(canBuy(getPlan("empresa_2_3")!, "empresa")).toBe(true);
expect(canBuy(getPlan("individual")!, "empresa")).toBe(true);
expect(suggestedPlan("empresa", 1)).toBe("empresa_2_3");
expect(suggestedPlan("empresa", 4)).toBe("empresa_4_6");
expect(suggestedPlan("individual", 1)).toBe("individual");
// db: conta Empresa, 4 profissionais ativas
expect(await act.startSubscriptionAction(input({ planId: "individual" }))).toEqual({ ok: false, code: "BILLING_SEATS_EXCEED", field: "4" });
expect(await act.startSubscriptionAction(input({ planId: "empresa_4_6" }))).toMatchObject({ ok: true }); // 21990
// db: ativar Individual numa conta Empresa de uma pessoa → tenants.plan = "individual"; abrir e desistir → segue "empresa"
// db: setFreePlanAction com assinatura vigente → BILLING_UNAVAILABLE
```

- [ ] **Step 2: Rodar.** Esperado: falham.
- [ ] **Step 3: Implementar.** Trocar `plan.sellable` por `canBuy` em `startSubscriptionAction` e `changePlanAction`; as duas contam a equipe por `countActiveProfessionals` (mesma regra das vagas), não por logins. `applyPreapproval` grava `tenants.plan = kind` do plano na mesma transação da ativação. `setFreePlanAction` aceita só `empresa` (a volta grátis ao Individual saiu da tela) e recusa conta com assinatura vigente.
- [ ] **Step 4: Tela.** Com `BILLING_SEATS_EXCEED`, `/assinar` mostra `TeamTooBig` com link para `/equipe`. Em Equipe, `billingOn` também é verdadeiro com assinatura vigente. `SeatUpgradeSheet` com cobrança e plano sem venda mostra "O Empresa chega em breve." e "Entendi"; nos dois aplicativos não há link de pagamento. A troca grátis em Equipe, sem assinatura e com `BILLING_ENABLED` desligada, continua como hoje.
- [ ] **Step 5: Rodar os testes e fazer commit** `feat(planos): conta Empresa paga a faixa da equipe e o plano segue o pagamento`.

### Task 8: "Contratar" do site

**Files:**
- Modify: `site/public/index.html`, `site/public/barbearia.html`, `site/README.md`
- Test: `tests/unit/site-planos.test.ts`, `tests/unit/site-loja.test.ts`

- [ ] **Step 1: Mudar os testes primeiro.** O endereço esperado passa a `https://app.bubbly.app.br/assinar?de=site(&amp;seg=barbearia)?&amp;plano=<id>&amp;ia=0&amp;periodo=m`. Nova asserção: nenhum `data-base` contém `/login`; "Testar grátis" e "Entrar" seguem em `/login`.
- [ ] **Step 2: Rodar** `npx vitest run tests/unit/site-planos.test.ts tests/unit/site-loja.test.ts`. Esperado: falham.
- [ ] **Step 3: Trocar todos os `data-base` das duas páginas** (`/login?criar=1` vira `/assinar?de=site`, mantendo `&amp;seg=barbearia` na barbearia) e rodar `node scripts/site-planos.mjs` para reescrever os `href`. O `?de=site` mantém válido o `&plano=` que `planos.js` acrescenta.
- [ ] **Step 4: Rodar os testes e `node scripts/site-planos.mjs --check`.** Esperado: passam.
- [ ] **Step 5: Commit** `feat(site): Contratar abre a página de pagamento`.

### Task 9: Conferência, PR e liberação

- [ ] **Step 1: Conferir no navegador local** com `BILLING_CHECKOUT_ENABLED=true` e credenciais de teste: site → `/assinar` → criar conta → voltar ao plano → Mercado Pago → `/assinar?voltou=1` → primeiro acesso → Meu plano com "Primeira cobrança 08/01/2027". Repetir com conta existente, desistindo no Mercado Pago, e com o user agent dos dois aplicativos.
- [ ] **Step 2: Suíte completa** `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Esperado: tudo verde.
- [ ] **Step 3: Revisão** com `secure-payment-implementation` e `superpowers:requesting-code-review` no branch inteiro. Corrigir o que for real.
- [ ] **Step 4: Push e PR rascunho** com capturas de `/assinar` e Meu plano. Juntar só com OK do Fernando.
- [ ] **Step 5: Liberação, cada passo com OK do Fernando:**

| Quando | O quê | Condição |
|---|---|---|
| ao juntar | tudo no ar com as chaves desligadas; "Contratar" mostra "abre em breve" | CI verde |
| depois da Tarefa 1 | conta que recebe conectada em `/admin/recebimento`, aviso do Mercado Pago apontando para `/api/billing/mercadopago` e `MP_BILLING_WEBHOOK_SECRET` no Railway | feito pelo Fernando |
| em seguida | `BILLING_CHECKOUT_ENABLED=true` no app e no worker | prova da Tarefa 1 passou |
| até 03/01/2027 | `BILLING_ENABLED=true` no app e no worker, para o aviso de 3 dias sair em 04/01 | uma assinatura real do Fernando conferida e cancelada sem cobrança |

- [ ] **Step 6: Volta atrás:** desligar `BILLING_CHECKOUT_ENABLED` só esconde novos cadastros se ninguém tiver assinado. Com assinatura ativa, a chave fica ligada, porque avisos e conferência dependem dela.
