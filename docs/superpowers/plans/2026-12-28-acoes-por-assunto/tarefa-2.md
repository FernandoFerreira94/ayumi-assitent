# Tarefa 2: Regras da equipe

**Files**
- Create: `src/features/team/{TeamRules.tsx,team-rules.ts}`; Test: `tests/unit/{team-rules.test.ts,team-rules-sheet.test.tsx}`
- Modify: `src/app/(app)/equipe/page.tsx`, `src/features/salon/{SalonCalendarChoice,PayrollPeriodRow}.tsx`, `src/features/salon/actions.ts`, `src/components/nav/nav-items.ts`, `src/features/team/{access,TeamSetupCard,ProfessionalSheet}.*`, `src/features/management/ui/ManagementView.tsx`, `src/features/finance/team/ui/TeamPanel.tsx`, `src/features/tour/pages.ts`, `src/features/suporte-ia/guia/equipe.ts`
- Replace: `src/app/(app)/recursos/page.tsx`, `src/app/(app)/ajustes/recursos/page.tsx` por redirecionamento
- Delete: `src/features/salon/FeaturesPanel.tsx` (a nota `SALON_CALENDAR_NOTE` vai para `SalonCalendarChoice.tsx`)

**Interfaces**
- `showTeamRules(a: { owner: boolean; plan: "individual" | "empresa"; activePros: number }): boolean` = `owner && (plan === "empresa" || activePros >= 2)`.
- `teamRulesSummary(f: Pick<Features, "commissionEnabled" | "payrollPeriod">): string`: "Comissão desligada" ou "Comissão ligada · fecha toda semana | a cada 2 semanas | por quinzena | todo mês".
- `TeamRules({ features, initialOpen }: { features: Features; initialOpen: boolean })`: linha e folha.
- `markTeamRulesSeen(): Promise<ActionResult>` em `salon/actions.ts`, com `salon.features`, chama `markFeaturesSeen`.

- [ ] **1. Regra pura.** `team-rules.test.ts`: os 4 resumos e o desligado; responsável Empresa com 1 pessoa vê; responsável Individual com 1 não vê, com 2 vê; gerente nunca.
- [ ] **2. Folha.** `team-rules-sheet.test.tsx`: a linha "Regras da equipe" abre a folha; ligar a comissão chama `saveFeatures({ commissionEnabled: true })` e mostra "Fechamento da equipe"; erro volta a chave; "Profissional vê todos os clientes" chama `saveFeatures({ professionalSeesAllClients })`; não há "Calendário do estabelecimento"; abrir chama `markTeamRulesSeen` uma vez; `initialOpen` já vem aberta.
- [ ] **3. Página.** Em `/equipe`, depois de `TeamList`, só quando `showTeamRules`. `?regras=1` vira `initialOpen`.
- [ ] **4. Endereços.** `/recursos` e `/ajustes/recursos` redirecionam para `/equipe?regras=1`, mantendo a query. Gerente em `/recursos` cai em `/equipe` sem folha; profissional segue para `/agenda`. Usar redirecionamento temporário (307), para poder voltar atrás.
- [ ] **5. Menu e textos.** Sai o item Recursos; "Ligue a comissão em Recursos" vira "Ligue a comissão em Regras da equipe" com `href="/equipe?regras=1"` em Gestão, Financeiro e ficha da pessoa; o passo vira "Regras da equipe". O tour `recursos` sai de `PAGE_TOURS`. Atualizar os testes que citam `/recursos` (`side-nav`, `app-menu`, `management-view`, `finance-team-tab`, `professional-sheet`, `team-setup-card`, `team-access`, `features-actions`, `settings-sections`) para o destino novo.
- [ ] **6. Fechar.** e2e `equipe`, `gestao`, `fechamento`, `tour-paginas`; fichas de equipe, gestão e perfil-ajustes; suíte; commit e PR.
