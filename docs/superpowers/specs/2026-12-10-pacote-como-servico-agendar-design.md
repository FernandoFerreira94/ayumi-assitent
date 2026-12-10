# Pacote como serviço no agendar (design)

Data: 10/12/2026 · Thread "Vender pacote como serviço no agendar" · Prancha aprovada: `/mnt/project-files/pacote-agendar/prancha-pacote-agendar.html`

## Por quê
Hoje (PR #414) o selo "Pacote à venda" no passo **Qual serviço?** abre a `SellPackageSheet`, que vende na hora e grava **pago** (Pix por padrão). O Fernando quer que o pacote entre no agendamento **como um serviço**: segue para Quando e Conferir, e só no último passo o profissional decide como o pacote é pago. O padrão é sempre **pagar o pacote todo**.

## Objetivos
- Tocar no selo marca o pacote (e o serviço que ele cobre); não abre folha de venda.
- O total do agendamento passa a ser o preço do pacote (+ outros serviços/extra − desconto).
- No Conferir, um campo **Pagamento do pacote** com 3 modos:
  1. **Tudo agora** (padrão): `Mandar link` (Mercado Pago, valor total) ou `Já recebi` (Pix/Dinheiro/Cartão, grava pago).
  2. **Agendar um dia**: link do total sai sozinho no dia/hora escolhidos (atalho novo "Dia do atendimento").
  3. **Sinal + restante**: sinal (sugestão = % do salão) por link agora ou `Já recebi`; restante com link agendado.
- **Decisão (opção A, Fernando 10/12):** o pacote libera as sessões quando o **sinal** cai (ou o total, nos outros modos). O restante fica "a receber" no pacote; link vencido sem pagar = push ao responsável.
- Venda e horário gravam numa operação só (falhou um, falha tudo). O atendimento já usa a sessão 1.
- **Regra nova do Fernando (10/12):** sempre que pedir sinal ou pagamento com link, mostrar qual recebimento está em uso: **Mercado Pago** ou **chave Pix do estabelecimento**. Vale no Conferir e na folha Pagamento do pacote. Outra thread cria o indicador compartilhado; reaproveitar se já existir quando implementar, senão uma linha simples local que depois troca.

## Não-objetivos
- Não muda a venda pela ficha/Planos (`SellPackageSheet` continua igual).
- Sem parcelamento em mais de 2 partes; sem vencimento automático do restante; sem cancelar o pacote por falta do restante.
- Editar atendimento não revende/recalcula o pacote.

## Anti-objetivos
- Nada pode virar "pago" sem dinheiro de verdade ou o "Já recebi" explícito.
- Venda pendente sem horário (ou horário sem venda) por falha no meio.

## Abordagens
1. **Pacote como item do agendamento** (escolhida): BookingSteps guarda o pacote escolhido e o plano de pagamento; `createAppointment` recebe `packageSale` e, na mesma transação, vende (`sellPackage`) e agenda (`insertAppointment` forçando esse pacote). Migration pequena para o restante.
2. Manter a folha de venda e abri-la depois de agendar: venda continua à parte (o que o Fernando quer tirar).
3. Pacote como serviço no catálogo: mistura preço de serviço e de pacote, bagunça Financeiro. Descartada.

## Como (decidido)
### Banco (migration `0133_package_balance.sql`, aditiva)
- `client_packages.balance_cents int null` (restante a receber depois de ativo), `balance_link_at timestamptz null`, `balance_link_sent_at timestamptz null`; índice parcial do varredor.
- `payments_online.kind` aceita `package_balance`.
- Rollback no topo do arquivo, como nas outras.

### Servidor
- `sellPackage` ganha `priceCents?` (preço com desconto, ≤ preço do modelo) e `split?: { depositCents, balanceLinkAt }` além do `link` atual. Modos:
  - Já recebi total → como hoje (grant + payment).
  - Link total (agora/agendado) → como hoje (`awaitingCents = preço`, `linkAt`).
  - Sinal por link → `awaitingCents = sinal`, `balanceCents = preço − sinal`, `balanceLinkAt`.
  - Sinal já recebido → grant + payment(sinal) + `balanceCents`, `balanceLinkAt` (pacote já ativo).
- `activatePaidPackage` não mexe no `balanceCents` (o restante continua).
- Restante: `openPackageBalanceCharge` (kind `package_balance`, valor = `balanceCents`, 48 h), `sendPackageBalanceLinkNow` (mesma trava/claim do link do pacote, texto "Falta R$ X do seu pacote de Y. Pague por Pix ou cartão: link"), varredor `sendDuePackageBalanceLinks` na rodada de 5 min (só pacote ativo: `awaiting_cents is null`). Pagou (`applyPackageBalance`): ledger `payment` com `client_package_id`, `balance_cents = null`; repetição idempotente por `external_id`. Pacote cancelado/sem restante → vira crédito (mesma regra do restante do horário).
- Link do restante vencido sem pagar → push "Restante do pacote de Ana em aberto" (mesmo caminho do vencido do pacote em `sync-run`).
- Ação manual `packageBalanceAction({ id, op: "received", method } | { id, op: "send" })`.
- `createAppointment` aceita `packageSale` (JSON no FormData), valida com zod, faz `lockTenant` + `sellPackage` + `insertAppointment({ packageId })`; `insertAppointment` ganha `packageId?` para forçar o pacote. Depois do commit, manda a confirmação de sempre e, se o modo pede link agora, `sendPackageLinkNow` (mensagem separada logo depois).
- Sem Mercado Pago (ou cliente sem telefone): só "Já recebi" em Tudo agora; "Agendar um dia" some; "Sinal + restante" só com sinal "Já recebi" e restante a receber (marcado à mão).

### Telas
- Qual serviço?: selo vira toggle ("Levar o pacote · …" marcado em roxo cheio); marcar liga o serviço; desmarcar o serviço desmarca o pacote. Um pacote por agendamento. Rodapé "1 serviço + pacote".
- Conferir: linhas "Serviço · sessão 1 de N" e "Pacote X · N sessões R$"; campo "Pagamento do pacote" (padrão "Tudo agora · link de R$ X" ou "Já recebi · Pix" sem MP) com a linha "Recebe pelo Mercado Pago" / "Recebe na chave Pix". Promoção/Sinal do serviço coberto somem (já é assim com pacote).
- Folha "Pagamento do pacote" (OptionSheet): segmentos Tudo agora | Agendar um dia | Sinal + restante, conforme prancha.
- Ficha/Planos/cartão do horário: pacote com restante mostra "R$ X a receber" + "Restante recebido" e "Mandar link do restante".

## Deixado ao construtor
- Textos finos e ícones dentro do catálogo `Icon.tsx`; testes unitários e de banco por regra nova; e2e não obrigatório (sem Postgres de e2e na nuvem).
