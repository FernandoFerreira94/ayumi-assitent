# Cancelar assinatura com proposta: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o cancelamento da assinatura por: segurar para confirmar, convite, proposta de 14 dias grátis com 15% de desconto em 1 mensalidade, ou cancelar direto.

**Architecture:** O desconto reaproveita `pending_change`: `amount_cents` recebe o valor com desconto e `pending_change` guarda a volta ao valor cheio, que o caminho atual (`settlePendingChange`) aplica na primeira cobrança aprovada. Sem migration. O `billing-sync` cobre aviso perdido e valor divergente. `CancelFlow` é refeito com o `GlassHoldButton` existente.

**Tech Stack:** Next.js 16 (server actions), Drizzle + Postgres, Mercado Pago preapproval, Vitest, Playwright. Nenhuma dependência nova.

**Spec:** `2026-12-26-cancelar-assinatura-design.md` e `prancha-cancelar-assinatura.html` (pasta `Projetos/bubbly`). No início da Tarefa 1, copiar spec e plano para `docs/superpowers/specs/` e `docs/superpowers/plans/` do repo.

## Global Constraints

- Execução e revisão em Sonnet, local. Branch nova a partir de `origin/main` (lido em 9a49f02d); nunca na `claude/ultimas-acoes`.
- 14 dias grátis; 15% em **1** mensalidade; preço final arredondado para baixo: 39,90 → 33,91; 129,90 → 110,41; 219,90 → 186,91; 359,90 → 305,91.
- Desconto só sobre o plano, nunca sobre a Agenda automática.
- Proposta uma vez por conta (`tenant_id`), só plano mensal no cartão, em dia, sem cortesia em curso e com a nova cobrança a no máximo 85 dias de agora.
- Ordem no Mercado Pago ao aceitar: baixar o valor, pausar, gravar. Assinatura pausada recusa mudança de valor (400).
- Apps da loja: nenhum preço em reais. iPhone cita só os 14 dias; Android pode citar 15%.
- "Continuar com o cancelamento" visível no convite e na proposta, com o mesmo tamanho do outro botão.
- Textos em português do Brasil, simples, sem travessão. Nenhum segredo, e-mail ou corpo do MP em log.
- Merge, deploy e ligação só com OK do Fernando. PR em rascunho.

## Review Focus

1. Aviso da cobrança com desconto se perde: o valor cheio volta assim mesmo (Tarefa 4).
2. Queda entre o Mercado Pago e o banco ao aceitar: a assinatura não fica pausada nem com valor errado (Tarefa 4).
3. Trocar de plano com a proposta valendo: desfazer uma descida não torna o desconto permanente (Tarefa 3).
4. Estorno da cobrança com desconto chega depois de o valor subir: é registrado (Tarefa 2).
5. Fechar a folha logo depois de cancelar, sem dizer o motivo: segue cancelada e a tela mostra isso (Tarefa 6).

---

### Task 1: Regras da proposta

**Files:**
- Create: `src/features/billing/offer.ts`
- Modify: `src/db/schema.ts` (`PendingPlanChange`), `src/features/billing/view.ts`
- Test: `tests/unit/billing-offer.test.ts`, `tests/db/billing-view.test.ts`

**Interfaces:**
- Produces:
  - `PendingPlanChange` ganha `offer?: { fullCents: number }` (valor cheio do plano atual enquanto o desconto vale).
  - `OFFER_DAYS = 14`, `OFFER_PERCENT = 15`, `OFFER_MAX_AHEAD_DAYS = 85`.
  - `type OfferSub = { planId; interval; autoAgenda; amountCents; pendingChange; status; cancelAtPeriodEnd; nextPaymentAt; currentPeriodEnd }`, derivado de `typeof billingSubscriptions.$inferSelect`.
  - `fullCents(s: Pick<OfferSub, "amountCents" | "pendingChange">): number`
  - `discountedCents(s: Pick<OfferSub, "planId" | "interval" | "autoAgenda" | "amountCents">): number`
  - `offerPendingChange(s: OfferSub, now: Date): PendingPlanChange`: mantém uma descida já agendada; sem ela, o próprio plano pelo valor cheio. Sempre `requestedAt = now` e `offer.fullCents = s.amountCents`.
  - `offerFor(s: OfferSub, c: { usedBefore: boolean; inCourtesy: boolean }, now: Date): { fullCents: number; discountedCents: number } | null`
  - `PlanView`: sai `retentionOfferUsed`; entram `offer: { fullCents: number; discountedCents: number } | null` e `discountFullCents: number | null` (valor cheio enquanto há desconto). `amountCents` segue sendo o cobrado; em `canceled` e `read_only` é o cheio.

`offer.ts` não importa `server-only` nem o banco (só tipos): a tela usa as constantes.

- [ ] **Step 1: Testes que falham** em `billing-offer.test.ts`:

```ts
it.each([["individual", 3990, 3391], ["empresa_2_3", 12990, 11041], ["empresa_4_6", 21990, 18691], ["empresa_7_10", 35990, 30591]] as const)(
  "%s: 15%% para baixo", (planId, full, off) => {
    expect(discountedCents({ planId, interval: "month", autoAgenda: false, amountCents: full })).toBe(off);
  });
it("não desconta a Agenda automática", () => {
  const add = autoAgendaPriceCents("individual", "month");
  expect(discountedCents({ planId: "individual", interval: "month", autoAgenda: true, amountCents: 3990 + add })).toBe(3391 + add);
});
it("descida agendada continua, com a marca da proposta", () => {
  const down = { planId: "individual", interval: "month", autoAgenda: false, amountCents: 3990, requestedAt: "2026-12-01T00:00:00.000Z" } as const;
  expect(offerPendingChange({ ...sub, planId: "empresa_2_3", amountCents: 12990, pendingChange: down }, now))
    .toEqual({ ...down, requestedAt: now.toISOString(), offer: { fullCents: 12990 } });
});
```

`offerFor` devolve `null` para cada caso, um por vez: anual, `past_due`, `cancelAtPeriodEnd`, `usedBefore`, `inCourtesy`, nova cobrança a 86 dias; com 85 dias devolve os valores.
- [ ] **Step 2: Rodar** `npx vitest run tests/unit/billing-offer.test.ts`. Esperado: FAIL, módulo não existe.
- [ ] **Step 3: Implementar `offer.ts`.** Parte do plano = `amountCents` menos `autoAgendaPriceCents` quando `autoAgenda`; preço = `Math.floor(parte * 85 / 100)` mais a Agenda. Só inteiros. A nova cobrança é `max(nextPaymentAt ?? currentPeriodEnd ?? now, now) + 14 dias`, igual a `grantCourtesy`.
- [ ] **Step 4: Teste do `loadPlanView`** em `billing-view.test.ts`: mensal em dia sem uso → `offer` com 3990 e 3391; concessão `cancel_offer` em **outra** assinatura da mesma conta → `offer: null`; com `pending_change.offer` → `amountCents: 3391`, `discountFullCents: 3990`; cancelada com desconto → `amountCents: 3990`. Ver falhar, implementar em `view.ts` (`usedBefore` = existe concessão `cancel_offer` da conta), ver passar.
- [ ] **Step 5: Atualizar os fixtures** que usam `retentionOfferUsed` (`billing-plan-ui`, `ios-store-texts`, `my-plan`, `pay-page`, `store-plan`, `billing-actions`). `PlanCard` e `StorePlan` passam provisoriamente `offerUsed={!view.offer}`.
- [ ] **Step 6:** `npm run typecheck` e os testes tocados passam. Commit: `feat(planos): regras da proposta ao cancelar`.

### Task 2: Aceitar a proposta e voltar ao valor cheio

**Files:**
- Modify: `src/features/billing/courtesy.ts` (`grantCourtesy`), `src/features/billing/apply.ts` (`applyAuthorizedPayment`)
- Test: `tests/db/billing-courtesy.test.ts`, `tests/db/billing-actions.test.ts`, `tests/db/billing-webhook.test.ts`

**Interfaces:**
- Consumes: `offerFor`, `offerPendingChange` da Tarefa 1.
- Produces: `grantCourtesy` com a mesma assinatura; com `source: "cancel_offer"` também aplica o desconto. `acceptRetentionOfferAction` não muda de contrato.

- [ ] **Step 1: Testes que falham** da concessão:
  - aceitar: `updatePreapprovalAmount("pre-live", 3391)` chamado **antes** de `pausePreapproval` (comparar `mock.invocationCallOrder`); linha com `amount_cents: 3391` e `pending_change` `{ planId: "individual", interval: "month", autoAgenda: false, amountCents: 3990, requestedAt, offer: { fullCents: 3990 } }`;
  - falha ao baixar o valor: `UNAVAILABLE`, nenhuma pausa, nada gravado;
  - falha na pausa: `updatePreapprovalAmount` chamado de novo com 3990, `UNAVAILABLE`, nada gravado;
  - segunda assinatura da mesma conta depois de ter usado na primeira: `OFFER_USED`;
  - anual, ou nova cobrança a 86 dias: `NOT_ELIGIBLE`, sem chamada ao MP;
  - `source: "admin"`: não mexe em `amount_cents`, `pending_change` nem no valor do MP.
- [ ] **Step 2: Testes que falham** do fim do desconto, em `billing-webhook.test.ts`, depois de aceitar:
  - cobrança aprovada de 3391 posterior a `requestedAt`: `updatePreapprovalAmount(id, 3990)`, linha com 3990 e `pending_change: null`, um pagamento de 3391;
  - cobrança recusada: `past_due`, segue 3391; a aprovação seguinte volta a 3990;
  - com descida agendada para outra faixa: assume a faixa e o valor da descida;
  - estorno do pagamento de 3391 depois da volta: pagamento `refunded` e assinatura `past_due` (hoje sai `ignored`).
- [ ] **Step 3: Rodar** `npx vitest run tests/db/billing-courtesy.test.ts tests/db/billing-webhook.test.ts` no banco de teste. Esperado: FAIL nos novos.
- [ ] **Step 4: Implementar em `grantCourtesy`.** A conferência de uso passa a filtrar por `tenant_id`, dentro da trava que já existe. O valor vai ao MP depois do link anual e antes da pausa. Se a pausa falhar, uma tentativa de restaurar o valor, com log `billing_offer_restore_failed` se ela também falhar (a Tarefa 4 conserta). Valor e `pending_change` entram no mesmo `update` das datas. O índice único por assinatura fica como está.
- [ ] **Step 5: Implementar em `applyAuthorizedPayment`.** Ler `existing` antes da conferência de valor; aceitar se `ap.amountCents` é igual a `sub.amountCents` **ou** a `existing.amountCents` da mesma assinatura. Cobrança nova com valor diferente continua `ignored`.
- [ ] **Step 6:** Os testes de `tests/db/billing-*` passam. Commit: `feat(planos): 14 dias grátis com 15% em uma mensalidade`.

### Task 3: Mudar de plano com a proposta valendo

**Files:**
- Modify: `src/features/billing/actions.ts` (`changePlanAction`, `upgradeSubscription`), `src/lib/errors.ts`
- Test: `tests/db/billing-actions.test.ts`

**Interfaces:**
- Consumes: `fullCents`, `PendingPlanChange.offer`.
- Produces: código `BILLING_OFFER_ACTIVE`: "Seu desconto está valendo. Dá para subir de plano depois da próxima cobrança."

- [ ] **Step 1: Testes que falham**, com a linha em 11041 e `offer.fullCents: 12990`:
  - subir para `empresa_4_6`: `BILLING_OFFER_ACTIVE`, sem chamada ao MP, linha igual;
  - descer para `individual`: `pending_change.planId` = `individual`, `amountCents: 3990`, `offer` mantida, `amount_cents` segue 11041;
  - voltar ao plano atual depois da descida: `pending_change` volta a `{ empresa_2_3, 12990, offer }`, nunca `null`;
  - sem proposta, os testes atuais de subir, descer e desfazer continuam iguais.
- [ ] **Step 2: Rodar** `npx vitest run tests/db/billing-actions.test.ts`. Esperado: FAIL nos novos.
- [ ] **Step 3: Implementar.** Comparar o valor pedido com `fullCents(s)`. Descer e desfazer passam a ler e gravar numa transação com `sqlLock(tenantId)`, para não cruzar com um aceite. `requestedAt` da proposta é mantido ao descer. `upgradeSubscription` repete a recusa dentro da trava.
- [ ] **Step 4:** Testes passam. Commit: `feat(planos): troca de plano respeita o desconto em curso`.

### Task 4: Conserto automático no billing-sync

**Files:**
- Modify: `src/features/billing/gateway.ts`, `mercadopago-billing.ts`, `sync-run.ts`
- Test: `tests/unit/billing-mercadopago.test.ts`, `tests/db/billing-sync.test.ts`; os objetos `gw` dos testes que usam `satisfies BillingGateway`

**Interfaces:**
- Consumes: `applyAuthorizedPayment`, `settlePendingChange`, `activeCourtesy`.
- Produces: `listAuthorizedPayments(preapprovalId: string): Promise<MpAuthorizedPayment[]>` na porta, por `GET /authorized_payments/search?preapproval_id=<id>&limit=15`, lendo `results` com `readAuthorizedPayment` ([referência](https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/authorized-payment-search/get)).

- [ ] **Step 1: Teste que falha** do adaptador: URL exata, lista lida e id inválido recusado sem chamada.
- [ ] **Step 2: Testes que falham** da rodada:
  - proposta com cortesia encerrada e cobrança aprovada de 3391 na busca, sem aviso: pagamento gravado, MP e linha em 3990;
  - a mesma rodada de novo: nenhum `updatePreapprovalAmount` a mais;
  - cortesia ainda em curso: não busca cobranças;
  - MP `authorized` com 3391 e linha em 3990 sem proposta: MP volta a 3990;
  - MP `paused` com 3391, linha em 3990 e nenhuma cortesia: `resumePreapproval` e depois 3990, nessa ordem, e a assinatura não vira `past_due`;
  - valores iguais: nenhuma escrita no MP;
  - falha no conserto de uma linha não para as outras.
- [ ] **Step 3: Rodar** os dois arquivos. Esperado: FAIL.
- [ ] **Step 4: Implementar.** `repairAmount(db, gw, id, now)` em `sync-run.ts`: transação com `forTransaction` e a trava `billing:<tenant>`, relê linha e MP, e só escreve se a linha está `active` sem cancelamento agendado, o recebedor é o nosso e os valores diferem. Roda antes de `applyPreapproval`, que então recebe a leitura já consertada. Depois, para linha com `pending_change.offer` e sem cortesia em curso, aplica cada cobrança da mais antiga para a mais nova e chama `settlePendingChange` se vier `settle`.
- [ ] **Step 5:** `npx vitest run tests/unit/billing-mercadopago.test.ts tests/db/billing-sync.test.ts` passa. Commit: `fix(planos): valor da assinatura se conserta sozinho`.

### Task 5: Cancelar sem exigir motivo

**Files:**
- Modify: `src/features/billing/actions.ts`
- Test: `tests/db/billing-actions.test.ts`

**Interfaces:**
- Produces:
  - `cancelSubscriptionAction(): Promise<ActionResult<{ usableUntil: string; readOnlyUntil: string }>>`, sem argumentos;
  - `saveCancelFeedbackAction(input: { reason: unknown; marketingOptIn: unknown }): Promise<ActionResult<null>>`; `reason` é um dos `CANCEL_REASON_IDS` ou `null`.

- [ ] **Step 1: Testes que falham:** cancelar sem motivo grava `cancel_at_period_end: true` e `cancel_reason: null`; o retorno depois do cancelamento grava os dois campos; motivo inválido ou opt-in não booleano: `VALIDATION`; sem permissão: `FORBIDDEN`; assinatura em dia, não cancelada: `NOT_FOUND` e nada gravado; duas contas: só altera a própria.
- [ ] **Step 2: Rodar** `npx vitest run tests/db/billing-actions.test.ts`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** O retorno vale para a assinatura mais nova da conta com `cancel_at_period_end` ou `canceled`. Ajustar as chamadas antigas nos testes. `CancelFlow` só é religado na Tarefa 6: até lá, chamar cancelar e em seguida o retorno, para o typecheck passar.
- [ ] **Step 4:** Testes e typecheck passam. Commit: `feat(planos): motivo do cancelamento vira opcional`.

### Task 6: Novo fluxo de telas

Usar antes `webcode-design-language` e `webcode-components`. A prancha é a referência dos textos.

**Files:**
- Modify: `src/features/billing/ui/CancelFlow.tsx`, `PlanCard.tsx`, `StorePlan.tsx`, `StayedCard.tsx`, `ManageSubscription.tsx`
- Test: `tests/unit/billing-plan-ui.test.tsx`, `tests/unit/store-plan.test.tsx`

**Interfaces:**
- Consumes: `PlanView.offer`, `PlanView.discountFullCents`, `acceptRetentionOfferAction`, `cancelSubscriptionAction`, `saveCancelFeedbackAction`.
- Produces: `CancelFlow` com `open`, `onOpenChange`, `currentPeriodEnd`, `nextPaymentAt`, `onStayed`, `offer: PlanView["offer"]` e `store?: "ios" | "android"`. Etapas: `"ask" | "invite" | "offer" | "done"`.

| Etapa | O que faz |
|---|---|
| `ask` | "Quer mesmo cancelar a assinatura?", linha do tempo atual, `GlassHoldButton` "Segure para cancelar", "Voltar". Com proposta vai a `invite`; sem ela, cancela |
| `invite` | "Quero ouvir a proposta" e "Continuar com o cancelamento", textos da prancha |
| `offer` | Próxima cobrança, "Valor dela" e "Depois dela"; "Aceitar a proposta" e "Continuar com o cancelamento" |
| `done` | Já cancelada; motivos e novidades opcionais; "Concluir" envia o que foi marcado e fecha; sem nada marcado, só fecha |

- [ ] **Step 1: Testes que falham** em `billing-plan-ui.test.tsx`, trocando o bloco "cancelar em 3 etapas":
  - abrir: não aparece "14 dias" nem "15%"; nenhuma ação chamada;
  - segurar com proposta: mostra o convite, sem "14 dias" nem "15%", sem cancelar;
  - "Quero ouvir": `21/01`, `R$ 33,91` e `R$ 39,90`; aceitar chama só `acceptRetentionOfferAction` e mostra "Que bom que você ficou!" com os dois valores;
  - "Continuar com o cancelamento", no convite e na proposta: chama `cancelSubscriptionAction` uma vez, sem argumentos;
  - segurar com `offer: null`: cancela direto, sem convite;
  - "Concluir" ou fechar em `done` sem nada marcado: `saveCancelFeedbackAction` não é chamada e `refresh` é;
  - "Concluir" com motivo e novidades: chama com os dois; falha do envio avisa e não diz que o cancelamento falhou;
  - erro ao cancelar ou aceitar: toast, e a etapa continua aberta com os botões liberados;
  - dois toques rápidos em cancelar: uma chamada.

  No jsdom, confirmar o segurar com os dois toques curtos do `GlassHoldButton`, como nos testes de `ClientGlass`.
- [ ] **Step 2: Testes que falham** em `store-plan.test.tsx`: nenhuma etapa tem `R$`; iPhone cita 14 dias e não cita desconto; Android cita "15% de desconto na próxima mensalidade".
- [ ] **Step 3: Rodar** os dois arquivos. Esperado: FAIL.
- [ ] **Step 4: Implementar `CancelFlow`.** A cada etapa, o foco vai para o título, com `tabIndex={-1}`. `busy` trava o fechamento. `router.refresh()` só ao fechar `done`. O ponto único de cancelar é `cancel()`: é nele que a biometria entra depois.
- [ ] **Step 5: Implementar os cartões.** Com `discountFullCents`, `PlanCard` e `ManageSubscription` mostram "Próxima cobrança: R$ 110,41" e "Depois dela: R$ 129,90". `StayedCard` recebe a proposta aceita e mostra os mesmos valores. `StorePlan` passa `store` conforme `android`.
- [ ] **Step 6:** `npm run lint`, `npm run typecheck` e `npm test` passam. Commit: `feat(planos): cancelar segurando e proposta só para quem quer ouvir`.

### Task 7: Prova no Mercado Pago e entrega

**Files:**
- Create: `scripts/mp-assinatura-desconto.mjs` (padrão de `scripts/mp-assinatura-data.mjs`: lê só `MP_TEST_ACCESS_TOKEN`, não imprime token nem e-mail)
- Modify: spec copiada para o repo (resultado da prova)

- [ ] **Step 1: Script** com `baixar <id>`, `pausar <id>`, `retomar <id>` e `ler <id>` (status, valor, `next_payment_date` e cobranças).
- [ ] **Step 2: Prova** com assinatura e comprador de teste, já paga pelo Fernando: baixar para 33,91, pausar, `ler`; tentar mudar o valor pausada e confirmar o 400; retomar depois da data original de cobrança, `ler` e esperar a cobrança. Passa se há **uma** cobrança, de 33,91, não antes do fim dos 14 dias, e a seguinte é um mês depois.
- [ ] **Step 3: Se cobrar antes, em dobro ou pular o mês,** parar e avisar o Fernando: a proposta não liga. O PR pode ficar pronto, sem merge.
- [ ] **Step 4: Conferir no navegador,** banco local e MP simulado, em 390 e 1280 px, claro e escuro: aceitar, recusar no convite, recusar na proposta, sem proposta, e só com teclado. Prints no PR.
- [ ] **Step 5: PR em rascunho** com o resultado da prova, os prints e os riscos: 90 dias de pausa na cortesia do admin e cobrança recusada sem botão de cancelar ficam fora. Merge só com OK do Fernando.

## Ordem

1 → 2 → 3 e 4 → 5 → 6. O script e a prova da Tarefa 7 podem começar já; o resultado decide só o merge.
