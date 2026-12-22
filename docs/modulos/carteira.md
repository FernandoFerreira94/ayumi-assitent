# Carteira da cliente (sinal, crédito, devolução, pacotes)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é o dinheiro da cliente dentro do estabelecimento: o sinal para reservar, o que falta pagar, o crédito quando ela cancela, a devolução, os pacotes de sessões e as promoções. Tudo fica num extrato que não se apaga; o sinal pode ser cobrado por link do Mercado Pago ou por Pix próprio, com taxa do cartão opcional.


**Finalidade:** controlar o dinheiro da cliente do salão (manual, sem gateway; não é a cobrança do Bubbly): sinal e saldo restante, crédito quando cancela, devolução e, nas próximas fases, pacotes e promoções. Plano completo e decisões D1-D6 (aprovadas em 19/11/2026): doc "Plano: sinal, estorno, créditos e pacotes".

## Onde está cada assunto

| Vai mexer em… | Abra |
|---|---|
| cancelar, faltar, crédito, devolução, extrato | [cancelamento, falta e crédito](carteira/cancelamento-credito.md) |
| pedir ou receber sinal, saldo a pagar, Mercado Pago, link agendado | [sinal](carteira/sinal.md) |
| pacote de sessões: vender, usar, saldo, desconto, agendar | [pacotes](carteira/pacotes.md) |
| vender pacote por link de pagamento | [venda de pacote por link](carteira/pacote-por-link.md) |
| promoção, desconto, presente de aniversário | [promoções e descontos](carteira/promocoes.md) |
| tela Planos: criar, pausar, excluir, escopo por profissional | [página planos](carteira/pagina-planos.md) |
| tela Pagamentos, taxa do cartão, quem recebeu | [recebimento](carteira/recebimento.md) |
| horário fixo dos planos | [horário fixo](carteira/horario-fixo.md) |
| cobrança da assinatura do Bubbly | [cobrança do assinante e pós-cancelamento](assinatura/pos-cancelamento.md) |

## Regras que não podem quebrar

- O extrato é imutável: nunca `UPDATE`/`DELETE` nele, nunca coluna de saldo ([cancelamento e crédito](carteira/cancelamento-credito.md)).
- Mexer em saldo só dentro do `lockTenant` ([cancelamento e crédito](carteira/cancelamento-credito.md)).
- Desconto de promoção nunca passa da soma dos serviços ([promoções](carteira/promocoes.md)).
- Sinal: antes de mudar cobrança ou link, leia [sinal](carteira/sinal.md).

## Arquivos

- `features/wallet/rules.ts` (puro): `appointmentPaid`, `walletBalance`, `cashIn`, `remainingCents`, `suggestedDeposit`, `cancelOutcome` (D1/D2), `walletEffect`, `walletStatement`, `payXPrice`, `sessionValue`, `packageExpiresOn`, `parsePolicy`, `DEFAULT_POLICY`.
- `features/wallet/core.ts`: `settleStatusChange`, `useCredit`, `refundCredit`, `clientBalance`, `appointmentPaidCents`, `paidCentsSql`, `cashInRange`, `livePaidCents`, `AUTO_DONE_REASON`, `clientMoves`, `appointmentMoves`, `recordPayment`, `reverseAppointmentPayments`, `getWalletSettings`, `saveWalletSettings`.
- `features/wallet/views.ts` (`templateView`), `features/wallet/promo-text.ts` (texto para divulgar), `ShareText.tsx`. `features/wallet/packages.ts`: `listTemplates`, `createTemplate`, `updateTemplate`, `deleteTemplate`, `setTemplatePaused`, `sellPackage`, `clientPackageList`, `pickSession`, `reserveSession`. UI: `PackageSheets.tsx`, `ClientWallet.tsx`.
- Telas: `app/(app)/planos` (pacotes e promoções) e `app/(app)/pagamentos` (extrato e regras; `ajustes/pagamentos` redireciona). Linha em Ajustes > "Clientes e agenda" leva para lá.

## Próximas fases

(planejado, não está no código) automações do job `client-wallet-daily` e fidelidade. O aniversário entrou como presente de desconto (ver [clientes.md](clientes.md)); a assinatura do Bubbly só depois do Mercado Pago.

## Cuidados

- Nunca `UPDATE`/`DELETE` no extrato; nunca coluna de saldo.
- Mexer em saldo dentro do `lockTenant` (duas telas usando o mesmo crédito).
- Dinheiro em centavos. Ganhos (receita = atendido) e caixa (pagamentos − devoluções) são números diferentes de propósito (D3).
- Testes: `tests/unit/wallet.test.ts`, `tests/unit/promo-text.test.ts`, `tests/unit/promotion-rules.test.ts`, `tests/db/promotions.test.ts`, `tests/e2e/promocoes.spec.ts`, `tests/db/wallet.test.ts`, `tests/e2e/pagamentos-ajustes.spec.ts`, `tests/e2e/pagamento.spec.ts` (sinal).

- 24/11: "Sinal recebido" com sinal pedido confirma o horário e, com "Avisar a cliente" ligado, manda "Recebi seu sinal" pelo worker (ver `lembretes.md`, migration 0060).
- 24/11: **Pix copia e cola** (`wallet/pix-brcode.ts`): BR Code estático do Banco Central gerado no app (chave normalizada por `normalizePixKey`, valor do sinal, nome do salão ≤25, cidade do endereço ≤15 ou "BRASIL", txid `***`, CRC16). Sai numa 2ª mensagem só com o código, logo depois da mensagem de agendamento com sinal pendente (`booking-send`). Chave não reconhecida = só a chave em texto (Ajustes > Pagamentos avisa). Comprovante continua conferido pela dona.
