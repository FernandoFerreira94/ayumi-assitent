# Gaveta "Próximos": linha do dia

**Pedido (Fernando, 24/12):** a tela "Próximos do dia" está muito simples; melhorar usando os componentes Liquid Glass já aprovados. A tela funciona no tema atual e no vidro, e o vidro fica só na conta WebCode até ele validar.

**Aprovado por ele:** prancha `proximos-do-dia/prancha-proximos-do-dia.html` (arquivos do projeto), opção A "Linha do dia", inclusive a versão em vidro.

## Como fica (celular, Painel)
- **Topo:** "Próximos", a data por extenso e o X, sempre abaixo do relógio do iPhone. O topo não rola.
- **Abas de dia:** "Hoje · 3" e "Amanhã · 2"; em outro dia, "Sáb 26 · 1" e "Dom 27". Sem ninguém, a aba fica sem número. A segunda aba mostra o dia seguinte com a mesma tela.
- **Barra do dia:** "Faltam 3" (hoje) ou "2 atendimentos" (outro dia), "termina às 19:00" e uma faixa do expediente com cada atendimento na cor do serviço, os concluídos apagados e um traço na hora atual.
- **Cartão do próximo:** o tempo que falta em destaque ("em 25 min", "faltam 50 min" com barra de andamento, ou o horário em outro dia), nome, serviço inteiro, horário e valor, situação, visita, faltas, "Última em 28 nov · já gastou R$ 540,00", observação, e Conversa, Remarcar e Ficha. Em atendimento, também "Concluir", que abre a folha do atendimento.
- **Depois:** linha do tempo com quem vem e os horários livres de 30 min ou mais entre eles; tocar em "Agendar" abre o agendar naquele dia, hora e profissional.
- **Dia sem ninguém:** Bolha (ou o mascote do salão), "Ninguém mais para hoje" ou "Domingo está livre", Agendar e "Ver horários vagos". Dia fechado diz "Fechado no domingo".
- **Empresa:** os chips valem para as duas abas. Em Todas, um bloco por profissional e o aviso de mesmo horário, como hoje.

## Não muda
Lingueta, arrastar para fechar, olhinho dos valores, permissões (gerente e profissional sem "já gastou") e a caixa do Painel no computador.

## Vidro (só com a chave da conta)
Abas (Tabs), X (Button), Concluir e Agendar (Button), grupo Conversa/Remarcar/Ficha (Button Group) e chips (Chips). Cartões, listas e textos ficam sem vidro. Sem a chave, sem WebGL2 ou enquanto o motor carrega, vale o tema atual.

## Caminhos considerados
1. **Tela nova na gaveta, com o vidro como camada por cima (escolhido).** Um HTML só para os dois temas; reaproveita a chave e o motor da base (PR 532).
2. Duas telas, uma por tema. Duplica regra e teste.
3. Esperar a base do vidro para fazer tudo junto. Segura a correção do topo e a tela nova sem necessidade.

Fora: opção B, horário livre antes do primeiro cliente (aparece só na barra), qualquer migration.
