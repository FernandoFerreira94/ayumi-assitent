# Liquid Glass no site (etapa 5, site)

**Por quê:** pranchas aprovadas (grupos 1, 2 e 7). Quem visita o site não tem conta, então a chave por conta não serve.

## O que muda
1. **Abertura:** os dois botões do topo em vidro.
2. **Perguntas frequentes:** cada pergunta vira um bloco separado.
3. **Plano Individual:** selo "Grátis até 31/12" correndo no canto, no lugar da faixa. Desde 01/01/2027, ou com `launchFree: false`, o selo diz "7 dias grátis".
4. **Telas do app nas páginas por profissão:** dá para arrastar com o mouse, e a troca não acontece mais sozinha. Sem setas e sem barra por cima.

## Quem vê
Só quem abre o site uma vez com `?vidro=1`: o navegador lembra, e `?vidro=0` desliga. Os outros recebem o site de hoje e não baixam nada a mais, fora `js/vidro-liga.js` (menos de 1 KB). Abrir para todos é trocar uma linha nesse arquivo.

## Caminhos
- **Pôr o vidro por baixo do HTML que já existe (escolhido):** textos, links e busca do Google seguem iguais, e sem JavaScript nada muda.
- Refazer as seções em React: outra página para manter, com risco para a busca.
