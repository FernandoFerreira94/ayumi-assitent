# Financeiro

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** mostra quanto a profissional já ganhou, quanto ainda vai receber, o que gastou (avulso ou fixo todo mês) e o saldo do mês, com meta do mês, taxa do cartão e valor líquido. Tem gráfico por serviço e por categoria de gasto, e as clientes que ainda devem ou pagaram adiantado.


**Finalidade:** previsto e recebido por período (mês), despesas lançadas pela dona e pizza de serviços/gastos. Na aba aparece como "Finanças".

## Arquivos
- `features/finance/summary.ts` (totais a partir dos agendamentos; usa valor cheio de cada serviço em `appointment_services`), `period.ts`, `expenses.ts`, `recurring.ts`, `actions.createExpense`/`editExpense`/`deleteExpense`/`editRecurring`/`setRecurringStatus`.
- UI: `ServicePie.tsx` (paleta própria validada, tema claro), `ExpenseList.tsx`, `NewExpenseSheet.tsx`. Tela: `app/(app)/financeiro`.
- Também usa `appointments/core.forecastCents`/`receivedCents`.

## Dados
- `expenses` (centavos, categoria, data, `recurring_id`), `recurring_expenses`, `expense_categories` (criadas pelo salão, RLS); lê `appointments`/`appointment_services`.

## Ligações
- **Usa:** appointments (status e valores com desconto), services.
- **Usado por:** Produtos — compra com "Lançar como despesa" vira uma Despesa na categoria padrão **Produtos** (`products/core.addStockMove` → `expenses.insertExpense`, nota "Compra: <produto>"; ver [produtos.md](produtos.md)). Meu perfil > Baixar meus dados monta o demonstrativo de gastos e lucro no `despesas.csv` (receita = concluídos; ver [perfil-ajustes.md](perfil-ajustes.md)).

## Cartão Saldo do mês
- `BalancePie.tsx` + regra pura `balance-pie.ts`: anel com quanto dos ganhos sobrou e quanto virou despesa; cores em `chart-colors.ts` (as mesmas de `MonthlyBars`). Tocar na fatia ou na legenda mostra a porcentagem.
- Estados: **divide** (sobra e despesa), **passou** (despesa maior que o ganho, anel vermelho e aviso) e **vazio**. "Sobrou" é o saldo **bruto** (ganhos − despesas).
- O anel se desenha ao abrir e ao trocar de mês (`.pie-draw` no `globals.css`, `key={ym}`); com movimento reduzido aparece pronto.
- Teste: `tests/unit/finance-balance-pie.test.tsx`.

## Tablet/desktop (18/11)
- `PageShell wide`; no `lg` duas colunas. Coluna nova (só `md+`): **Últimos 6 meses** (`MonthlyBars.tsx`, recebido x gastos, um eixo, hover com saldo, clique abre o mês, tabela sr-only), **Quem mais trouxe no mês** (top 5 concluídos) e **Faltas no mês** (% sobre concluído + faltou, valor perdido). Regras puras em `insights.ts` (`monthsUpTo`, `byMonth`, `topClients`, `noShows`; testes em `tests/unit/finance-insights.test.ts`). Ganhos mostra "mês anterior" no `md+`.
- Celular igual (as caixas novas ficam `hidden md:grid`).

## Pagamentos das clientes (19/11)
- Caixa "Pagamentos das clientes" (celular e desktop): A pagar (em aberto sem marcação) e Adiantado (pago antes do começo), com totais; tocar abre a `PaymentSheet` da agenda. Regra em `finance/payments.ts` (`splitPayments`), UI `PaymentList.tsx`.
- Não muda Ganhos/Previsto: recebido continua = concluído.
- 19/11 (carteira PR 2): "Entrou no caixa" (`wallet/core.cashInRange`, pela data do pagamento) e sinal: A pagar soma o que falta, "Adiantado e sinais" soma o que já entrou; **A receber** desconta o já pago (`paidCents`). Ver [carteira.md](carteira.md). "Como funciona" (regras do dinheiro da cliente) ao lado de "Pagamentos das clientes".

## Despesas fixas (30/11)
- Molde em `recurring_expenses` (nome, valor, categoria, `due_day` 1–31, `status` active/paused/ended, `last_month`). Gasto lançado leva `expenses.recurring_id` (selo **Fixa**). Migration 0071.
- Regras em `finance/recurring.ts`: `launchMonth` lança **só o mês atual** (sem retroativo) com a data do vencimento (dia 31 → último dia do mês). Idempotente: o UPDATE do cursor `last_month` e o INSERT vão na mesma transação; rodar 2x (ou em paralelo) não duplica e apagar o gasto do mês não faz ele voltar.
- Quem lança: job `recurring-expenses` do worker (00:10 BRT, todo dia) e `recurring-run.launchRecurringOnOpen` ao abrir o Financeiro no mês atual. Criar a fixa já lança o mês atual.
- Editar a fixa vale para os próximos meses; "Mudar também em <mês>" atualiza o lançado do mês. Pausar não lança; retomar lança só o mês atual. Encerrada não volta (histórico fica).
- UI: `RecurringCard.tsx` (caixa + Ver todas + editar/pausar/encerrar), chave "Repetir todo mês" no `NewExpenseSheet`, `EditExpenseSheet.tsx` (editar/apagar qualquer gasto; num gasto Fixa muda só aquele mês, `actions.editExpense`).
- Lista: "Gastos do mês" = pizza sem legenda + acordeão por categoria (`ExpenseGroups.tsx`, `expenses.groupByCategory`), barra na cor da fatia, 8 por categoria + "Mostrar mais". Ícone/cor por categoria em `category-ui.ts`.
- Testes: `tests/unit/finance-recurring.test.ts`, `tests/db/recurring-expenses.test.ts`, e2e em `financeiro.spec.ts`.

## Categorias de gasto e campos redondos (01/12)
- 6 padrão no código (`category-ui.ts`: `BUILTIN_CATEGORIES`, fixas) + até 20 do salão em `expense_categories` (nome 1–24, sem repetir nem com as padrão, cor `tint`, `icon`; ícone escolhido de `CUSTOM_ICONS` (20 desenhos do Icon.tsx; padrão `sparkles`)). Migration 0072.
- `expenses.category`/`recurring_expenses.category` guardam o id padrão ou o uuid (CHECK no banco); as ações conferem com `categoryExists` (RLS esconde as de outro salão). Nome resolvido na leitura (`catalog` + `findCat`): renomear vale para todo o histórico, gráfico e demonstrativo exportado; id sumido vira "Outros".
- Excluir com gastos/fixas: move para a categoria escolhida (padrão Outros) na mesma transação (`removeCategory`).
- UI: `CategoryField.tsx` (quadradinhos, "Nova" ali mesmo, "Editar" em folha aninhada), `DueDayField.tsx` (vencimento 1–31) e `components/ui/DateField.tsx` (Hoje/Ontem/Outro dia + calendário que abre dentro da folha). Sem `<select>`/`<input type=date>` nativo no Financeiro.

## Meta do mês (07/12)
- `tenants.monthly_goal_cents` (migration 0115, CHECK > 0 e < 100000000, `GRANT UPDATE` ao `app_user`); null = sem meta. Config em um lugar só: aqui, pela `GoalSheet.tsx` (vaul, campo em R$ com `maskMoney`, "Remover meta"), ação `actions.saveMonthlyGoal` (campo `goal`; vazio remove).
- Regra pura em `finance/goal.ts` (`goalProgress`, `parseGoal`): `pct` 0–100 (99 no máximo até bater a meta), ticket = ganho/concluídos do mês se houver 5 ou mais, senão a média dos concluídos dos últimos 90 dias (`goal-data.loadGoal`); `visitsLeft` com `ceil`, `null` com ticket 0 ou meta batida (nunca divide por zero, e a tela então só mostra "Faltam R$ X").
- UI: `GoalBar.tsx` (barra fina + "Faltam R$ X · cerca de N atendimentos") dentro do cartão de Saldo/Ganhos; sem meta, só o link "Definir meta". No Painel (desktop/tablet) a mesma barra substitui a barra do cartão do mês, só quando há meta (`dashboard/data.goal`, `PeriodCards`); respeita o olhinho de ocultar valores.
- Testes: `tests/unit/finance-goal.test.ts`, e2e em `financeiro.spec.ts` (só roda no CI).

## Aba Equipe (13/12, plano Empresa)
- Abas **Despesas** e **Equipe** (`FinanceTabs.tsx`) só para a dona com 2+ profissionais ativas (`getMenuData().activePros`); senão a tela é a de sempre. `?aba=equipe`, `?p=<profissional>`, `?m=` vale para as duas.
- `features/finance/team/`: `load.ts` (`loadTeamFinance`, só `owner`), `queries.ts` (por semana e por serviço, só concluídos), `core.ts` (`buildTeamView`, regra pura), `ui/` (`TeamTab`, `TeamList`, `TeamPanel`, `WeeklyBars`, `TeamProSheet`). Tela: `app/(app)/financeiro/TeamSection.tsx`.
- **Faturado** = base da comissão (`commissionsInRange.receivedCents`: concluídos pagos + sinal retido de falta). Faturado = parte dela + fica para o estabelecimento. Aluguel: fica só o aluguel. Dona: tudo fica. Comissão desligada: sem divisão.
- Semana e serviços não contam o sinal retido (diferença pequena, aceita). Pode diferir do "Ganhos" da aba Despesas quando há concluído não pago.
- Ligações: **Usa** team (comissão, papéis), management (`appointmentsHref`), salon (`commission_enabled`). Atalhos para Gestão, Agendamentos, Pagamentos e Regras da equipe.
- Testes: `tests/unit/finance-team-core.test.ts`, `finance-team-tab.test.tsx`, `tests/db/finance-team.test.ts`, e2e em `financeiro.spec.ts`.

## Em vidro (só com a chave)
- Meta em `GoalInput` (campo do kit) e "Vence todo dia" (`DueDayField`) com a grade na `Folhinha`, setas e Esc.

## Cuidados
- Previsto = tudo que não foi cancelado nem faltou (`no_show`); recebido = só `done`; o resumo mostra **A receber** = previsto − recebido (`summary.pending`, 19/11), para não repetir o valor de Ganhos (`appointments/core.forecastCents`/`receivedCents`). Remarcado transfere sem duplicar. Mudança em status ou desconto mexe aqui.
- Dinheiro sempre em centavos.
- Testes: `tests/e2e/financeiro.spec.ts`, `tests/db/expenses.test.ts`, `tests/unit/finance.test.ts`, `pricing.test.ts`.
- Largura no celular: todo grid de coluna única usa `grid-cols-1` (minmax(0,1fr)); sem isso um texto longo sem espaço (nota do gasto, nome do serviço) alarga a tela inteira.
- **Taxa do cartão e Líquido** (onda 1, Task 9): no cartão de resumo, abaixo de **Ganhos**, aparecem "Taxas do cartão" e "Líquido" **só quando a taxa gravada no período é diferente de 0** (`wallet/core.feesInRange`, por `occurred_at` do extrato). **Ganhos continua bruto**; Líquido = Ganhos − taxas. A taxa é configurada em Pagamentos (ver `carteira.md`).
- Pendências decididas (07/12), mantidas como estão: (1) Saldo e meta do mês seguem **brutos**; Líquido é só linha extra em Ganhos. (2) A taxa conta pela **data do pagamento**, então o sinal de um atendimento ainda não concluído já entra em Líquido e Ganhos/Líquido podem divergir no mês. Rever se o dono pedir Saldo líquido.

## Tour da página (16/12)
- `PageTourGate id="financeiro"`: alvos `data-tour="fin-resumo"` (seção Resumo) e `fin-despesa` (botão de lançar). Não abre com `?abrir=` nem na aba Equipe. E2e: `tour-paginas.spec.ts`.

## Vendas de produtos (28/12)
- Ganhos = serviços + produtos das vendas pagas (`withSales`, `paidSales`); a taxa de cartão da venda soma em "Taxas". O dinheiro do serviço cobrado na venda já está no extrato do cliente, sem somar duas vezes. Ver [vendas.md](vendas.md).
