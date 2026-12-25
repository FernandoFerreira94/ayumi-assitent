# Link de agendamento em Liquid Glass

**Por quê:** toda tela em redesenho passa a usar o Liquid Glass; o link é a tela que o cliente do estabelecimento vê. Prancha aprovada em 24/12 (6 itens).

## O que muda no vidro
- Etapas no topo: Serviço, Horário, Confirmar.
- Profissional, dia e horário: um grupo por escolha, com a lente correndo até a opção tocada.
- Código do WhatsApp em 6 casas; o último número já confere. Código errado avisa e limpa.
- Botões e campos de vidro; ações do próximo horário num corpo só.
- Onda verde só quando o horário já sai confirmado.

Cartões, textos, regras e passos continuam os mesmos.

## Regras
- Liga só no link cujo dono tem a chave do vidro (hoje, a conta WebCode). Quem só trabalha no estabelecimento não liga.
- Sem a chave: tema atual, sem baixar o motor.
- Sem WebGL2 ou com movimento reduzido: tudo funciona, com fundo em CSS e sem animação.
- Celular a partir de 360 px, toque de 44 px, campos com 16 px.

## Caminhos considerados
1. **Um fluxo só, com peças de dois visuais (escolhido):** regra de agendamento num lugar; correção vale para os dois temas.
2. Uma página copiada para o vidro: mais simples de apagar depois, mas toda correção teria de ser feita duas vezes.

## Fora
Componentes `@ui-sdk`, função nova, vidro no resto do app.
