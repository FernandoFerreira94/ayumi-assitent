# Tarefa 3: Visão geral, Uso, Assinantes e Pagamentos

**Files:** Modify `app/admin/{page,uso/page,assinantes/page,pagamentos/page}.tsx`, `features/admin/ui/{SalonLists,BillingPending,UsageTable,TestPlanCard,SubscribersView,PaymentsView,OverviewLists}.tsx`.

**Consome:** tudo da tarefa 1.

- [ ] Visão geral, nesta ordem: "Neste mês" (`MonthNav`, Agendamentos, Mensagens); "Estabelecimentos hoje" (Cadastrados, Ativos em 7 dias, WhatsApp ligado, Clientes); "Parados há 7+ dias" e "Chegaram em 30 dias" lado a lado em `lg`; "Agendamentos em 12 meses" e "Estabelecimentos novos em 12 meses" lado a lado em `lg`; cobrança. Títulos dos gráficos e listas não mudam (o e2e usa). Notas e tons dos indicadores não mudam. Com mês passado escolhido o primeiro bloco se chama "No mês".
- [ ] Uso: "Resumo do mês" (`MonthNav` + 5 indicadores) e "Por estabelecimento" (contagem no cabeçalho, linhas no celular, tabela em `lg`).
- [ ] Assinantes: "Assinaturas" (abas, busca, filtros, lista) ou `BillingPending`; depois "Plano de teste" (texto atual, busca, linhas, contagem no rodapé).
- [ ] Pagamentos: "Resumo do mês" usa `MonthNav` com `basePath="/admin/pagamentos"` no lugar da cópia local; "Pagamentos" com Exportar CSV no cabeçalho, filtros e lista. `PaymentsView` recebe `exportHref: string`.
- [ ] `rounded-3xl border` internos de tabela e de item saem. `OverviewLists` troca o `Card` local por `AdminBlock`.
- [ ] `pnpm vitest run tests/unit/admin-*` passa; commit.
