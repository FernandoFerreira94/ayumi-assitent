# Card da equipe (modo "Todos") com borda por categoria

**Pedido (27/12):** opção A (três linhas, valor, término e status por extenso) com borda na esquerda
categorizando: atendido, confirmado, pendente, faltando sinal.

## Categorias, em ordem de prioridade (vale a primeira que casar)

| # | Quando | Borda | Texto |
|---|---|---|---|
| 1 | faltou ou cancelado | cinza (`muted`) | Faltou / Cancelado |
| 2 | concluído | verde (`ok`) + ✓ | Atendido |
| 3 | sinal/pagamento pedido e não recebido (`payment.state === "deposit_requested"`) | vermelho (`fail`) | Falta sinal / Falta pagamento |
| 4 | aguardando confirmação, quer remarcar ou cancelar | âmbar (`wait`) | o de `statusLabel` |
| 5 | confirmado | azul (`read`) | Confirmado |

Bloqueio não é atendimento: sem borda de categoria. A cor nunca vai sozinha: o status está escrito.

## Card (só `TeamDayList`)
Esquerda: início e término. Meio: cliente e valor; serviço e duração; selo do status e quem atende.
A borda verde em volta (PR 567) vira a borda da esquerda; o ✓ fica.

## Fora do escopo
Grade do dia (colunas e individual), sem mudança. Sem banco, sem dependência nova.

## Abordagens
A três linhas (escolhida pelo Fernando), B profissional em destaque, C com botões de ação.
