# Financeiro do Empresa: abas Despesas e Equipe (design)

Data: 13/12/2026. Prancha aprovada: `prancha-financeiro-equipe.html` (mesma pasta; cópia no PC em `Projetos\bubbly\financeiro-equipe`).

## Intenção
A dona do plano Empresa quer ver no Financeiro quanto **cada profissional fez de dinheiro**, além da visão geral dos gastos. Duas abas: **Despesas** (o Financeiro de hoje) e **Equipe** (produção em R$ por profissional).

## Abordagens consideradas
- **A (escolhida):** aba Equipe só com dinheiro feito (faturado, parte dela, fica para o estabelecimento, ticket, por semana, top serviços). Gestão fica com a operação (ocupação, faltas, horários vagos). Fechamento e pagamento da equipe ficam em **Pagamentos › Equipe** (decisão de outra thread, 13/12). Só links entre as telas.
- B: levar a Gestão inteira para o Financeiro. Descartada: tela pesada e a gerente perderia acesso.

## Regras
- Abas aparecem só para a **dona** com **2+ profissionais ativas** (mesma regra do item Gestão no menu, `getMenuData().activePros`). Individual e Empresa com 1 ativa: Financeiro igual a hoje, sem abas.
- `?aba=equipe` abre a aba Equipe; padrão = Despesas. `?p=<professionalId>` seleciona a profissional (id inválido = Todos). Mês `?m=` vale para as duas abas.
- **Faturado** = base da comissão (`commissionsInRange.receivedCents`: pago dos concluídos + sinal retido de faltas). Assim faturado = parte dela + fica para o estabelecimento, sempre. Texto de apoio: "recebido dos atendimentos concluídos". (Pode diferir do "Ganhos" da aba Despesas quando há concluído não pago; aceito.)
- **Parte dela** = `professionalCents`; **fica para o estabelecimento** = `salonCents + rentCents` (aluguel: o que fica é o aluguel; parte dela = recebido − aluguel). Dona: tudo fica para o estabelecimento, sem "parte dela".
- **Comissão desligada** (`getFeatures().commissionEnabled = false`): mostra só faturado, lista, gráfico e serviços; no lugar da divisão, aviso "Ligue a comissão em Recursos para ver quanto fica para o estabelecimento" com link `/recursos`.
- Variação ▲/▼ contra o mês anterior (faturado e ticket).
- **Por semana:** faixas do mês 1–7, 8–14, 15–21, 22–28, 29–fim; empilhado por profissional no Todos; uma cor + linha tracejada da média da equipe (faturado da semana ÷ profissionais com atendimento) na profissional.
- **Serviços que mais rendem:** top 4 (Todos) / top 3 (profissional) por R$ (base comissão), agrupado por id do serviço com nome atual, com contagem.
- Lista ordenada por faturado desc; profissional sem nada no mês fica no fim com R$ 0. Cor = `professionals.color` (padrão "lav").
- Desktop: lista à esquerda (360 px; 300 px no tablet), painel à direita troca sem recarregar (estado no cliente + `history.replaceState`), fade 150 ms (respeita `prefers-reduced-motion`). Celular: cartão Todos + lista; tocar abre **folha** (Sheet) da profissional.
- Botões: "Ver atendimentos dela" → `/agendamentos?profissional=<id>&de=<1º dia>&ate=<último dia>`; "Ver na Gestão" → `/gestao`; rodapé do Todos: "Ocupação e faltas na Gestão" e "Pagar a equipe em Pagamentos".
- Estados: carregando (esqueleto da lista e do painel), mês vazio (mascote + "Os números aparecem quando os atendimentos forem concluídos"), erro (mensagem + "Tentar de novo"; a aba Despesas não depende da Equipe).
- Sem migration, sem tabela nova, sem exportação nova.

## Não-objetivos
Produtos vendidos por profissional; gerente na aba; exportar a aba; fechamento/pagamento (fica em Pagamentos).

## Para quem executa
Visual igual à prancha com componentes reais do app (`glass`, `PageShell wide`, `Icon`, Sheet existente, `formatBRL`). Base: branch `claude/empresa`, PR para `claude/empresa` (nunca main).
