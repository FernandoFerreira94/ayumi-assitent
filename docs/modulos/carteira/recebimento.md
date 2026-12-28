# Carteira · Recebimento

Parte da ficha [Carteira](../carteira.md).

## Página Pagamentos

Prancha: `/mnt/project-files/pagamentos-pagina/prancha-pagamentos-variacoes.html` (versão **A, "Extrato do mês"**, aprovada).

- **Rota `/pagamentos`** no menu, grupo Gestão, depois de Financeiro (`nav-items.ts`, `AppMenu`, ícone `pagamentos`). `PageShell back` (não é tela da barra de baixo).
- **Topo:** mês com setas (`?m=AAAA-MM`, mesmo `finance/period`), cartão "Recebido em <mês>" (pagamentos − devoluções do extrato no mês, quantos e quantos pelo Mercado Pago), Aguardando, Estornos e, no desktop, Crédito de clientes (`statement.creditTotals`, soma dos saldos positivos com a regra do `walletEffect`).
- **Abas** (`ui/PaymentsTabs`, `?aba=receber|configurar`): Movimentos | A receber | Configurar; no desktop (lg) as duas primeiras alternam à esquerda e Configurar fica à direita. `MonthNav` mantém a aba. **A receber** (`ui/ToReceive`): `splitPayments(ownerMoneyRows(listDay(mês)))`, a mesma conta do Financeiro; tocar abre a `PaymentSheet`. O topo mostra "A receber" (no lugar de "Aguardando"; o filtro de Movimentos fica).
- **Movimentos** (`ui/PaymentsMoves`): `statement.loadStatement` junta, sem tabela nova, (1) extrato `client_ledger` payment/refund do mês sem as correções (anulada e anulação), com origem por `statement-rules.ledgerSource` (Mercado Pago por `external_id mp:`, pacote, "Recebido ao concluir", crédito avulso, comprovante aceito em `deposit_proofs`, manual); (2) `payments_online` sem pagamento que valeu no mês (a mais nova por horário; aberto no prazo = aguardando, senão vencido; horário cancelado/faltou some); (3) sinal pedido pelo Pix próprio sem pagar e sem cobrança online. Chips Todos/Pagos/Aguardando/Vencidos/Estornos com contagem, grupos por dia (Hoje/Ontem), detalhe em folha com Horário, Forma, Quando, Falta no dia, imagem do comprovante (`/api/deposit-proofs/<id>`), "Mandar novo link" (mesma `resendDepositLinkAction` do card), "Ver o horário" (`/agenda?d=`) e "Ficha do cliente".
- **Configurar:** `DepositModeCard` (com `MP_ENABLED`) + `ui/PaymentRules` (linhas no estilo Ajustes: Sinal sugerido, Chave Pix, Cancelamento e falta; a validade dos pacotes mora em Pacotes, `wallet/PackageValidity`; cada uma abre folha com `WalletSettingsForm only=[...]`, que mantém os outros campos escondidos no form para o salvar não zerar nada) + atalho Pacotes e promoções → Planos + "Como funciona".
- **Pix próprio sem chave (13/12):** o `DepositModeCard` mostra faixa âmbar com "Cadastrar chave Pix" (abre a mesma `ui/WalletSheet` das linhas) e avisa por toast ao escolher o modo. Como o cartão, só aparece com `MP_ENABLED=true`.
- **Ajustes:** a linha Pagamentos (`settings/sections.ts`) leva a `/pagamentos?aba=configurar`; `/ajustes/pagamentos` só redireciona (`?aba=pacotes` → Planos; `?mp=ok|erro` vai junto). Retorno do OAuth (`urls.settingsUrl`) e `DepositModeCard` usam o endereço novo. Ações revalidam `/pagamentos`.
- Testes: `tests/unit/payments-statement.test.ts`, `tests/db/payments-statement.test.ts`, `tests/e2e/pagamentos-ajustes.spec.ts`.
- Plano Empresa (depois): profissional vê só os movimentos dele.

## Taxa do cartão

Migration 0116.

- `tenants.card_fee_bps` (pontos-base, 399 = 3,99%, CHECK 0-2000; 0 = sem taxa; `GRANT UPDATE` de coluna para `app_user`). Tela: Pagamentos > "Taxa do cartão" (campo "Taxa do cartão (%)" no `WalletSettingsForm`, parte `fee`; aceita vírgula ou ponto, até 2 casas, validado em `rules.parsePolicy`).
- `client_ledger.fee_cents` (inteiro, default 0): `wallet/core.recordPayment` lê a taxa do estúdio e grava `rules.cardFeeCents` na linha, só para `method === "cartao"` e sem `externalId` (pagamento do Mercado Pago já vem com a taxa do provedor). Trocar a taxa depois **não mexe** nos pagamentos antigos.
- `reverseMoves` copia `-fee_cents` na anulação, então desmarcar pago/sair de concluído anula a taxa junto. O extrato continua só com INSERT.
- `feesInRange(tx, range)` soma `fee_cents` por `occurred_at` (anulações já negativas); alimenta "Taxas do cartão" e "Líquido" no Financeiro (ver `financeiro.md`).
- Testes: `tests/unit/wallet.test.ts`, `tests/db/wallet.test.ts` ("taxa do cartão").

## Quem recebeu

Migration 0140.

- `client_ledger.payee` = `salon` | `professional` (padrão `salon`; `professional` só em atendimento de quem aluga; a anulação copia o do original). Crédito do cliente e sessão de pacote ficam sempre `salon`.
- Quem recebe o sinal ou o link: `payments/receiver.receiverOf`. O Movimentos do salão (`payments/statement`) não lista nem soma `professional`; quem aluga vê o dela em Meus números > Meus recebimentos (`payroll/queries.myReceiptsOf`).
