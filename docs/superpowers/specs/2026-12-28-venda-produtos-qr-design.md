# Vender produtos com cobrança por QR: desenho

28/12/2026. **Aprovado pelo responsável em 28/12 às 7h29 ("Aprovar e construir")**, com o pedido do mesmo minuto já incluído abaixo. Prancha clicável: `/mnt/project-files/produtos-venda-qr/prancha-vender.html`.
Substitui a "Parte 2" de `2026-12-04-produtos-vendas-design.md` só no que está escrito aqui.

**Pedido:** "criar uma lógica de dar gasto nos produtos como vender ou mostra que vendeu, dando a opção de vender sozinho ou junto com algum atendimento, dando a opção de gerar um qrcode para pagamento sempre confirmado as ações antes para o usuário saber o que está fazendo e o que vai acontecer."

**Pedido de 28/12, 7h29:** "Quero uma ação rápida no painel no button de + também e o sistema precisa entende sobre o valor restante para pagar podendo separar o valor para pagar sozinho do produto e precisa ser algo fácil e prático também fácil de visualizar humanos tem preguiça então o quanto mais fácil for melhor porém com toda segurança possível".

**Por quê (leitura nossa):** hoje Produtos só controla entrada e uso. "Vendido no mês" e "Lucro bruto" mostram R$ 0 fixo e quem vende precisa baixar o estoque e cobrar por fora.

## Metas
- Vender ou cobrar em poucos toques, pelo + ou por Produtos, avulso ou com atendimento, com ou sem cliente.
- Mostrar sozinho quanto falta do atendimento e cobrar tudo junto, só os produtos ou só o serviço.
- Escolha inteira em uma tela, sem rolar em 402 x 800 px com um produto.
- Cobrar por QR Code na tela e confirmar sozinho quando o dinheiro cair.
- Antes de cada ação que mexe em dinheiro ou estoque, um resumo diz o que vai acontecer.
- Estoque e Financeiro mudam uma única vez, só quando a venda está paga.

## Não metas (primeira entrega)
Maquininha Point, conta conjunta, link da venda no WhatsApp, comissão de produto, dividir em várias formas de pagamento, usar crédito do cliente na venda, nota fiscal, devolver dinheiro pelo Bubbly, reservar estoque enquanto o QR está aberto. Os cinco primeiros e o crédito vêm do desenho de 04/12 e continuam possíveis sobre esta base.

## O que seria fracasso
Baixar estoque duas vezes; mostrar "pago" sem o dinheiro ter caído; dinheiro recebido que some sem aviso; criar crédito de cliente por causa de produto.

## Abordagens
| | Como | Preço |
|---|---|---|
| **A. Uma venda, um pagamento (escolhida; já aprovada em 04/12 como "conta única")** | A venda tem produtos e, se quiser, o que falta de um atendimento. Um QR para o total | O valor pago precisa ser repartido entre produto e serviço |
| B. Duas cobranças | QR do produto separado do link do atendimento | O cliente paga duas vezes na mesma hora |
| C. Produto como linha do atendimento | Soma no preço do horário | Não vende avulso; mexe em comissão, sinal e desconto |

## Restrições
- Por estabelecimento (`requireTenant` + `withTenant`, RLS). Preço, custo e total são calculados no servidor.
- Migration só com adições. Merge com migration só com confirmação do responsável.
- Log sem telefone, token, QR ou resposta do provedor.
- `docs/regras-ui.md`: ação em folha, fonte de 16 px ou mais, celular, tablet e desktop.

## Dados
**`product_sales`**: uma venda.
- Pode não ter produto nenhum: "Só serviço" é uma venda com itens vazios e `service_cents` maior que zero.
- Só uma cobrança aberta com serviço por atendimento (índice único): não dá para ter dois QR Codes cobrando o mesmo restante.
- `client_id` e `appointment_id` opcionais (viram null se o registro for excluído; a venda fica).
- `status`: `awaiting`, `paid`, `cancelled`, `expired`, `review`, `refunded`.
- `method`: `qr_mp`, `pix_key`, `pix`, `dinheiro`, `cartao`.
- `products_cents`, `discount_cents` (só nos produtos), `service_cents`, `total_cents` = produtos − desconto + serviço, `fee_cents` (taxa do cartão só sobre a parte dos produtos).
- `request_key` único por estabelecimento (toque duplo), `created_by`, `created_at`, `paid_at`, `cancelled_at`.

**`product_sale_items`**: produto, nome, quantidade, preço e custo **do momento da venda**. Só inserção.

**`stock_moves`** (já existe): `tab_line_ref` = id do item. Índice único impede a segunda baixa do mesmo item. A devolução é uma linha `return` com `reverses_id`, que já é único.

**`payments_online`** (já existe): tipo `sale`, coluna `sale_id`, uma cobrança por venda. O cliente fica só na venda.

**`client_ledger`** (já existe): coluna `sale_id`.

**Onde fica cada parte do dinheiro.** O produto fica na venda. O serviço entra no extrato do cliente como pagamento normal daquele atendimento. No plano de 04/12 o produto também ia para o extrato, e isso mudou: lá, pagamento sem atendimento vira crédito do cliente. Assim, um relatório esquecido deixa de somar, mas nunca inventa crédito.

## Confirmação do QR (Mercado Pago)
1. Conferir e tocar em "Gerar QR Code": grava venda `awaiting` e cobrança, e só depois chama o Mercado Pago. Se a chamada falhar, "Tentar de novo" reusa a mesma cobrança e a mesma chave de idempotência.
2. O QR vale 30 minutos, o mínimo aceito pelo Mercado Pago.
3. Três caminhos percebem o pagamento: o **webhook** (assinatura conferida, aviso repetido ignorado, valor lido na API e nunca no corpo do aviso), a **tela aberta** (pergunta a cada 5 s; o Mercado Pago é consultado no máximo a cada 15 s) e o **worker** (a cada 5 min).
4. Os três chamam a mesma função, que trava estabelecimento, venda e atendimento, nessa ordem, e decide:

| Venda está | Chegou pagamento aprovado e com valor exato |
|---|---|
| `awaiting` | vira `paid`: baixa estoque, grava a parte do serviço, avisa |
| `paid`, mesmo pagamento | nada (repetido) |
| `paid`, outro pagamento | não muda a venda; avisa "pago duas vezes, devolva um pelo Mercado Pago" |
| `cancelled` ou `expired` sem ter sido paga | vira `review` ("Conferir") e avisa |
| `review`, `refunded` ou cancelada depois de paga | nada |

- Valor diferente: `review` e aviso. Nada entra no estoque nem no Financeiro.
- `review` pede uma escolha: **"Entreguei, valer a venda"** (vira `paid`) ou **"Já devolvi o dinheiro"** (vira `refunded`).
- Estorno no Mercado Pago: venda `paid` vira `refunded`, sai do Financeiro e avisa. O estoque **não** volta sozinho, porque o produto pode não ter voltado: há o botão "O produto voltou".
- O que faltava no atendimento foi pago por outro meio enquanto o QR estava aberto: o excedente vira crédito do cliente, como já acontece no link do restante.

**Cancelar o QR:** o Bubbly pede o cancelamento ao Mercado Pago primeiro. Se já tinha sido pago, aplica o pagamento e mostra "Pago". Se o Mercado Pago não responder, nada muda e a tela pede para tentar de novo.

**Risco a provar antes de liberar:** a API exige um e-mail de quem paga, e no balcão não há esse dado. Usaremos um e-mail técnico fixo do Bubbly, sem mandar dado do cliente. Um Pix real de baixo valor precisa provar que isso funciona. Até lá o QR do Mercado Pago fica desligado por `MP_SALE_QR` e o resto funciona.

## Sem Mercado Pago
O QR usa a chave Pix do estabelecimento. O Bubbly não enxerga esse Pix, e a tela diz isso. A venda fica aguardando até alguém tocar em "Já caiu na conta" e confirmar. Sem chave cadastrada, a opção leva ao cadastro.

## Já recebi
Dinheiro, cartão ou Pix: depois do resumo, a venda nasce `paid` e tudo é gravado junto.

## Com atendimento
- A folha lista os horários de hoje com "Falta R$ X" ou "Pago". O que está acontecendo agora já vem escolhido, só se for um; com dois ou mais ao mesmo tempo, a pessoa escolhe. O nome aparece de novo no resumo. "Trocar" abre a lista.
- **O que cobrar agora**, quando falta valor e há produto: "Tudo junto" (padrão), "Só produtos" ou "Só serviço", cada um com o valor. Sem produto, cobra só o que falta.
- **Separado:** o resumo diz o que "Fica para depois". Depois do primeiro pagamento, a tela mostra "Ainda falta R$ X" e o botão "Cobrar R$ X agora", que passa pelo resumo de novo. "Deixar para depois" fecha: o serviço continua como "Falta" no atendimento e os produtos não cobrados não são gravados.
- O que falta é sempre lido no servidor na hora. Pago uma vez, some da lista.
- Link de sinal ou restante aberto para o mesmo horário é cancelado, e o resumo avisa.
- Atendimento de quem aluga cadeira não pode ser cobrado junto, porque o dinheiro é da pessoa. Os produtos podem ser vendidos vinculados.
- Horário cancelado ou falta não pode ser cobrado.

## Resumo antes de agir
Usa o componente `Conferencia`. Sempre lista: total e forma; estoque de cada produto, de X para Y; o que entra no Financeiro; o que acontece com o atendimento; e, no QR, que nada muda antes do pagamento. O total conferido vai junto no envio: se preço ou valor em aberto mudou, o servidor recusa e mostra o valor novo.

Estoque insuficiente avisa e deixa vender, porque o produto pode estar na prateleira sem ter sido lançado. O saldo fica negativo e aparece em "Estoque baixo".

## Cancelar venda paga
Resumo vermelho e confirmação de identidade. O estoque volta, a venda sai do Financeiro e o pagamento do atendimento é desfeito. A tela diz que o dinheiro não volta sozinho. A venda sai do mês em que foi paga.

## Telas
- **Produtos:** botão "Vender"; "Vender" em cada produto de revenda; aba **Vendas** (Aguardando, Pago, Conferir, Cancelada, Vencida, Devolvida); faixa "QR Code aguardando" para reabrir. Números reais. Valores não podem cortar em telas de 365 px.
- **Menu +:** "Vender ou cobrar" é a primeira ação, no Painel e em todas as páginas. O menu com várias ações só existe nas contas com Liquid Glass; nas outras o + continua abrindo o agendamento, e a venda abre por Produtos, pelo cartão do atendimento e pela busca. No computador, há um botão na barra lateral.
- **QR Code aberto:** aparece no topo da folha "Vender ou cobrar" e em Produtos, para reabrir.
- **Atendimento:** "Vender produto" no cartão.
- **Lucro bruto** = produtos − desconto − custo − taxa. Item sem custo entra com custo zero e a tela avisa.
- **Financeiro:** Ganhos e saldo somam produtos, com a linha "Serviços R$ X · Produtos R$ Y". Compra de mercadoria já é despesa, então o custo não é descontado de novo. A pizza já aprovada recebe os ganhos já somados e não muda.
- **Pagamentos, Meu caixa e histórico do cliente:** mostram a venda.

## Permissões
| | Vender | Cancelar | Custo e lucro |
|---|---|---|---|
| Dono | sim | sim | sim |
| Gerente | sim | sim | não |
| Recepção | sim, pelo + e pelo cartão | sim | não |
| Profissional | sim, pelo + e pelo cartão; só vê os próprios atendimentos | só o que vendeu | não |

Recepção e profissional não abrem a página Produtos hoje, e isso não muda.

## Decisões nossas para conferir
Vender sem estoque avisa e deixa; estorno não devolve estoque sozinho; venda cancelada sai do mês em que foi paga; crédito do cliente fica para depois.

## Fontes
[Pix na API de Orders](https://www.mercadopago.com.br/developers/en/docs/checkout-api-orders/payment-integration/pix) (e-mail obrigatório, 30 min a 30 dias) · [Cancelar order](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/cancel-order/post) (ler na íntegra ao executar a tarefa 3).
