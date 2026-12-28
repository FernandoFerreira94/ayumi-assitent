# Assinatura · Regras e transições da cobrança

Parte da ficha [Assinatura](../assinatura.md).

## Cobrança do assinante: regras e transições

Assinatura da própria Bubbly pelo Mercado Pago (desligada por `BILLING_ENABLED`). Tabelas `billing_subscriptions`, `billing_payments`, `billing_events` (migration 0122; escrita só pelo dono do banco, `app_user` só lê).

- `rules.ts` (puro): `mapPreapprovalStatus` (authorized→active, paused→past_due, cancelled→canceled, ou expired se ainda `pending`; `canceled`/`expired` nunca voltam) `matchesPlan` (id, `amount_cents` da linha, BRL e intervalo iguais) e `ignoredAuthorization` (pendente autorizada ou pausada que não vai ativar).
- `apply.ts` (autorização em linha `expired`: devolve o id para cancelar, loga e avisa o admin): `applyPreapproval` e `applyAuthorizedPayment` decidem pelo objeto lido na API, uma transação por assinatura com a linha travada (`for update`), sem chamar o MP. Aviso com valor/moeda/intervalo/`external_reference` diferente = `ignored` (pagamento já registrado vale pelo valor da época, para o estorno atrasado entrar). Troca de plano (`replaces_id`): a antiga vira `canceled` na mesma transação e `cancelOldMpId` volta para quem chamou cancelar no MP depois do commit. Pagamento: um por `mp_payment_id`; `refunded`/`charged_back` são finais (leitura atrasada não desfaz); `rejected`/devolvido põe `active`→`past_due`, `approved` põe `past_due`→`active`.
- `webhook.ts` + rota `POST /api/billing/mercadopago` (07/12): `handleBillingWebhook(req, gw, env?, now?, hooks?)`. Confere `x-signature` com `MP_BILLING_WEBHOOK_SECRET` (`verifyMpSignature` de payments) → 401; `BILLING_ENABLED` e `BILLING_CHECKOUT_ENABLED` desligados → 200 `disabled` sem tocar no banco. Só os tópicos `subscription_preapproval`, `subscription_authorized_payment` e `payment` (compra de pacote) agem (o resto = `ignored`); nunca confia no corpo, relê na API e aplica via `apply.ts`. Evento `billing:<tópico>:<x-request-id>` em `billing_events` (repetido já processado = `duplicate`; `processed_at` marcado ao fim). Com `MP_BILLING_COLLECTOR_ID` definido, recebedor lido (`MpPreapproval.collectorId`, para a cobrança do ciclo lê o preapproval dela) diferente = `ignored`. `cancelOldMpId` → `gw.cancelPreapproval` depois do commit (falha só é logada); `past_due` chama `hooks.notifyPastDue(tenantId)` (no-op até a Task 8). Erro inesperado (inclui índice único do apply) propaga e a rota responde 500 para o MP reenviar.
- Testes: `tests/unit/billing-rules.test.ts`, `tests/db/billing-apply.test.ts`, `tests/db/billing-webhook.test.ts`.

## Compra de pacote

Pagamento único no Checkout Pro, na conta das assinaturas. `buyPackAction` (só a dona, só salão pago pela Bubbly com direito ao saldo; o valor vem de `packs.ts`) e `openPackCheckout` (reusa a pendente do mesmo pacote e forma por 23 h; 5 compras novas por hora). `applyPackPayment` é idempotente e chamada por três caminhos: webhook (tópico `payment`), volta à tela (`syncMyPacksAction`) e `billing-sync` (`syncPendingPacks`, vira `cancelled` após 48 h; pagamento atrasado ainda aprova). Só `refunded` é final, e contestação conta como reembolso. Log `billing_pack_double_payment` = devolver o segundo pagamento no painel do MP. Cada compra manda o `notification_url` com o tópico `payment`.

## Proposta ao cancelar

- **O que é** (27/12/2026): 20% na próxima mensalidade (39,90 → 31,92), só sobre o plano. Sem dias grátis, sem pausa, data igual.
- **Quem vê** (`offer.ts#offerFor`): uma vez por conta, só mensal no cartão, em dia, sem cortesia em curso e com a cobrança a mais de 24 h (o MP não muda cobrança já gerada). No app do iPhone não aparece.
- **Aceitar** (`retention.ts`): baixar o valor no MP e gravar. `amount_cents` recebe o valor com desconto e `pending_change` guarda a volta ao cheio (`offer.fullCents`). O uso é uma linha `cancel_offer` de 0 dias (`0175`), que nunca conta como cortesia.
- **Voltar ao cheio:** a primeira cobrança aprovada sobe o valor no MP (`settlePendingChange`), pelo aviso ou pelo `billing-sync`.
- **Trocar de plano:** compara valor cheio com valor cheio; subir espera a cobrança com desconto (`BILLING_OFFER_ACTIVE`); descer e desfazer mantêm a volta.
- **`billing-sync`:** assinatura em dia com valor no MP diferente do gravado é levada ao da linha (pausada sem cortesia é retomada antes).

## Aviso de mudança de plano (`0180`)

Ao entrar depois de uma troca, a responsável vê um diálogo com o plano novo e o que ganhou ou perdeu (`ui/PlanNoticeDialog.tsx`, montado no layout do app; não aparece em só consulta). `rememberPlan` (`plan-before.ts`) grava em `tenants.plan_before` a chave de antes (`PlanKey`); **todo ponto novo que troque o plano ou a faixa chama `rememberPlan` antes da escrita** (hoje: admin, ativação, subida e descida agendada). `planNotice` (`plan-change.ts`, puro) compara com a chave atual e tem os textos: recurso novo de um plano entra nessas listas, sem preço e sem citar o Mercado Pago (vale nos apps das lojas). "Entendi" limpa a coluna.

## Excluir a conta com plano (`0181`)

- A exclusão apaga as linhas de `billing_*` por cascata. Por isso `salon/delete-account.ts` grava antes, na mesma transação e com o `billingLock`, o que falta no Mercado Pago em `billing_exit_tasks` (só ids e datas, sem `tenant_id`; RLS sem policy).
- `exit-rules.ts` (puro): `exitPlan` (o que a folha avisa) e `exitTasks` (o que cancelar e devolver). Sem reembolso, menos no arrependimento (CDC, art. 49): 7 dias de calendário do primeiro pagamento da assinatura, ou da compra do pacote, devolvem o valor inteiro. Cobrança que sair depois da exclusão sempre volta.
- `exit.ts#runExitTasks`: roda na exclusão (a action espera até 8 s) e no `billing-sync` a cada 15 min, mesmo com o cadastro fechado. **Falha do MP nunca impede excluir a conta**: a tarefa fica aberta e, falhando há mais de 1 h, avisa o admin (`billing_exit_failed`).
- `deleteAccount` recusa conta com plano (`DELETE_PLAN_ACTIVE`) se a tela não mostrou o aviso.
- Fora daqui: desistir em 7 dias sem excluir a conta, e pacote com link aberto pago depois da exclusão (suporte).
- Pendência: conferir a devolução e o cancelamento no sandbox do MP antes de ligar a cobrança.
