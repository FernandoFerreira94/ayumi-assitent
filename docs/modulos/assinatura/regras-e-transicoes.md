# Assinatura · Regras e transições da cobrança

Parte da ficha [Assinatura](../assinatura.md).

## Cobrança do assinante: regras e transições

Assinatura da própria Bubbly pelo Mercado Pago (desligada por `BILLING_ENABLED`). Tabelas `billing_subscriptions`, `billing_payments`, `billing_events` (migration 0122; escrita só pelo dono do banco, `app_user` só lê).

- `rules.ts` (puro): `mapPreapprovalStatus` (authorized→active, paused→past_due, cancelled→canceled, ou expired se ainda `pending`; `canceled`/`expired` nunca voltam) e `matchesPlan` (id, valor do `plans.json` no cartão, BRL e intervalo iguais).
- `apply.ts`: `applyPreapproval` e `applyAuthorizedPayment` decidem pelo objeto lido na API, uma transação por assinatura com a linha travada (`for update`), sem chamar o MP. Aviso com valor/moeda/intervalo/`external_reference` diferente = `ignored`. Troca de plano (`replaces_id`): a antiga vira `canceled` na mesma transação e `cancelOldMpId` volta para quem chamou cancelar no MP depois do commit. Pagamento: um por `mp_payment_id`; `refunded`/`charged_back` são finais (leitura atrasada não desfaz); `rejected`/devolvido põe `active`→`past_due`, `approved` põe `past_due`→`active`.
- `webhook.ts` + rota `POST /api/billing/mercadopago` (07/12): `handleBillingWebhook(req, gw, env?, now?, hooks?)`. Confere `x-signature` com `MP_BILLING_WEBHOOK_SECRET` (`verifyMpSignature` de payments) → 401; `BILLING_ENABLED` e `BILLING_CHECKOUT_ENABLED` desligados → 200 `disabled` sem tocar no banco. Só os tópicos `subscription_preapproval` e `subscription_authorized_payment` agem (o resto = `ignored`); nunca confia no corpo, relê na API e aplica via `apply.ts`. Evento `billing:<tópico>:<x-request-id>` em `billing_events` (repetido já processado = `duplicate`; `processed_at` marcado ao fim). Com `MP_BILLING_COLLECTOR_ID` definido, recebedor lido (`MpPreapproval.collectorId`, para a cobrança do ciclo lê o preapproval dela) diferente = `ignored`. `cancelOldMpId` → `gw.cancelPreapproval` depois do commit (falha só é logada); `past_due` chama `hooks.notifyPastDue(tenantId)` (no-op até a Task 8). Erro inesperado (inclui índice único do apply) propaga e a rota responde 500 para o MP reenviar.
- Testes: `tests/unit/billing-rules.test.ts`, `tests/db/billing-apply.test.ts`, `tests/db/billing-webhook.test.ts`.
