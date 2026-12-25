# Liquid Glass no app, etapa 2 (parte 1): Painel

**Pedido (24/12):** seguir com as pranchas aprovadas. Ordem combinada: Painel, depois atendimento, em PRs separados. Vidro só na conta com a chave; as outras contas ficam iguais.

## Decidido nas pranchas
- **Dias (grupo 3):** um cartão de vidro com o mês, três botões redondos (anterior, próxima, abrir o mês) e a linha D a S. O dia escolhido é um círculo que viaja; hoje escolhido é vermelho, outro dia é roxo e o número de hoje continua vermelho. A semana abre no mês no mesmo lugar. Embaixo: resumo à esquerda, Atualizar e Hoje à direita. Mantém deslizar com o dedo e dia fechado em cinza; setas com 44 px.
- **Ganhos do dia (grupos 3 e 5):** cartão de vidro que fica no topo enquanto a agenda passa por trás; o recebido rola até o valor novo.
- **Faixas (grupo 2):** fim do teste e sem internet viram pílulas de vidro que flutuam no topo.
- **Avisos (grupo 10):** com 2 ou mais, uma pilha "Avisos (n)" com "Ver todos"; o importante vem primeiro.
- **Meta do mês (grupo 12):** a barra vira um tubo com líquido roxo.
- **Dicas (grupo 16):** só no computador, nos botões do alto e em "Onde sobra horário".

## Caminhos considerados
1. **Peças nossas sobre o motor, reaproveitando a faixa de dias de hoje (escolhido).** Mantém links, deslizar, dias fechados, bolinhas da equipe e a escolha imediata do dia. Da biblioteca entram só `glass-counter` e `glass-tooltip`, sem alteração.
2. Usar o `GlassCalendar` da biblioteca. Perde os três pontos prometidos (deslizar, cinza, setas maiores), os dias deixam de ser links, e o kit não pode ser editado.

## Minhas escolhas
- As setas fazem o mesmo que deslizar: o mesmo dia da semana na semana vizinha. Com o mês aberto, vão ao dia 1 do mês vizinho (ou a hoje), como o seletor de mês de hoje.
- Escolher um dia não fecha o mês; quem fecha é a seta, como na prancha.
- O cartão de ganhos só fica preso no celular. No computador ele divide a linha com os números da semana e do mês.
- Preso no topo, o cartão ocupa a largura toda depois que a Bolha sai da tela.
- "Novidade no chamado" não tem x na pilha: ela some ao abrir o chamado, como hoje.
- Faixas de só consulta e de saldo de mensagens seguem como hoje (o saldo é da etapa 4).
- O Calendário não muda nesta parte.

## Regras que valem para tudo
Sem a chave: mesmo HTML, nada baixado. Sem WebGL2, com menos transparência ou mais contraste: fundo atual, legível. Movimento reduzido: troca direta, sem animação.

## Risco
Mais peças de vidro na tela que mais rola. Falta o teste no iPhone. `LIQUID_GLASS=off` no Railway desliga tudo.

## Pronto quando
A conta com a chave vê as seis peças no celular e no computador; os testes atuais passam sem mudar; a pessoa aprova.
