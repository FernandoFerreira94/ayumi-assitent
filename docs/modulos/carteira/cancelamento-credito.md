# Carteira · Cancelamento, falta e crédito

Parte da ficha [Carteira](../carteira.md).

## Base

- **Extrato imutável** `client_ledger` (migration 0049): cada linha é um movimento; saldos são sempre soma. O app só faz `SELECT`/`INSERT` (GRANT + gatilho `client_ledger_no_change`). Corrigir = linha do **mesmo tipo com valor negativo** e `reverses_id` apontando a original (uma anulação por linha, `UNIQUE`).
- **Tipos:** `payment`, `refund`, `credit_in`, `credit_use`, `retained`, `expire` e `session_*` (pacotes, ainda sem uso). Efeito de cada um no topo da migration e em `features/wallet/rules.ts`.
- **Política do salão** em `tenants`: `deposit_pct` (30), `cancel_notice_hours` (24), `late_cancel_keeps_deposit`, `no_show_keeps_deposit`, `no_show_uses_session` (todos true), `package_valid_days` (90), `pix_key`. Tela: Ajustes > Pagamentos (`WalletSettingsForm`, ação `saveWalletSettingsAction`).
- **Ligação com a agenda:** `insertAppointment` com "já pagou" e `setPayment` gravam/anulam pagamento do total no extrato (`wallet/core.recordPayment`, `reverseAppointmentPayments`). `paid_at`/`payment_method` continuam e são o que a tela lê; o extrato é a fonte para as próximas fases. A migration copiou os pagos de antes.
- **Clientes:** cliente com movimento na carteira é anonimizada, nunca apagada (`clients/core.deleteClientRow`).

## Cancelar, faltar, crédito e devolver

- **Status ↔ carteira** (`wallet/core.settleStatusChange`, chamado no `appointments/core.setStatus`): ir para `cancelled`/`no_show` aplica `cancelOutcome` com a política do salão: `credit_in` (vira crédito) e `retained` (sinal fica), os dois com `appointment_id`. Sair de cancelado/faltou anula esses dois (o pago volta ao atendimento); indo direto para `done`, esse acerto é desfeito **antes** da baixa do que falta, senão o dinheiro conta duas vezes. A lista "Últimas ações" não deixa desfazer se o crédito já foi gasto ([ultimas-acoes.md](../ultimas-acoes.md)); o botão de status do cartão não confere isso. Cancelado/faltou não aceita `setPayment` (NOT_ALLOWED) e o card esconde o selo de pagamento.
- `setStatus` devolve `{ wallet: Outcome | null }`; o toast do card diz "R$ X virou crédito da cliente; sinal de R$ Y ficou para o salão". Recebe `createdBy`.
- **Crédito automático:** `insertAppointment` usa o crédito da cliente (`useCredit`, dentro do `lockTenant`) no que o sinal/"já pagou" não cobriu; cobrindo tudo, marca `paid_at`. Devolve `credit` e a folha de agendar avisa "Usou R$ X do crédito da cliente". `setPayment` desconta a parte paga com crédito.
- Pago do atendimento agora = `appointmentPaidCents` (pagamentos + crédito usado − o que saiu); concluir dá baixa só do que falta disso.
- **Ficha da cliente** (`ClientWallet`, dentro de `ClientCardContent`): "Crédito no salão", extrato (`rules.walletStatement`, só o que mexe no crédito) e **Devolver** (`refundCreditAction` → `refundCredit`, `refund` sem atendimento, no máximo o crédito, com `lockTenant`). Some quando nunca houve crédito.
- WhatsApp: a cliente "cancelar" vira `reschedule_requested` (não cancela), então não mexe na carteira.

## Em vidro (só com a chave)
- Sinal sugerido, prazo e validade do pacote abrem `ui/SelectCurto` (mesmo `name` no formulário que o `<select>` de sempre).
