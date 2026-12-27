# Tarefa 2: Tela e botão em Ajustes

**Files**
- Create: `src/app/(app)/ajustes/agenda-automatica/{page.tsx,loading.tsx}`, `src/features/agenda-ia/{actions.ts,view.ts,ui/AgentScreen.tsx,ui/AgentIntro.tsx,ui/RulesSheet.tsx}`
- Modify: `src/features/settings/{sections.ts,summary.tsx}`, `src/features/team/access.ts`, `src/features/search/catalog.ts`, `src/features/salon/FeaturesPanel.tsx`, `src/features/billing/ui/MyPlan.tsx`
- Test: `tests/unit/agenda-ia-tela.test.tsx`, `tests/db/agenda-ia-actions.test.ts`, `tests/e2e/agenda-automatica.spec.ts`

**Consumes:** `agentAccess`, `loadAgentConfig`, `saveAgentConfig` (Tarefa 1).
**Produces:** `loadAgentView(tenantId, now): Promise<{ access; onSale: boolean; whatsappOn: boolean; config; usage: { used: number; limit: 150; state: UsageState; resetsOn: string } }>`; `saveAgentAction(patch): Promise<ActionResult>`; seção `agendaIa: { href: "/ajustes/agenda-automatica", title: "Agenda automática", icon: "sparkles", tint: "lavender" }`.

**Decisões**
- Referência de montagem: `public-booking/online/OnlineScreen.tsx`. Peças pela tabela "Peças de vidro" do README.
- Linha logo após "Agendamento online". Status: "Ligada", "Desligada", "Parada até 1º de {mês}" ou "Conheça". Não aparece com `access: "none"`, nem com `locked` antes da venda (`!AUTO_AGENDA_AVAILABLE`).
- Ordem da tela: interruptor, Agendar/Remarcar/Cancelar (`ui/Abas` com "Sozinha", "Pede ok", "Não faz"), quem não está cadastrado, recado, consumo do mês. Cada ajuste salva sozinho; erro volta o valor e mostra toast.
- Textos: "A IA atende no WhatsApp"; "Atender quem não está cadastrado" com "Ligue só se este número for do trabalho."; "Recado para a IA" abre sheet com 1.000 caracteres.
- `locked` à venda: três linhas do que a IA faz e "Ver plano" (`/ajustes/plano`). Com `iosStore`, sem o botão.
- Consumo: normal "{n} de 150 conversas"; 80% amarelo; 100% "A IA parou de atender até 1º de {mês}".
- Em Recursos, conta `ready` troca o "Em breve" por atalho para a tela.
- Só dona e gerente gravam (`salon.settings`). A action confere acesso e WhatsApp de novo ao ligar.

- [ ] **1. Testes (falham):** as cinco linhas da tabela "Onde fica o botão" da spec, uma por caso; no iPhone nenhum texto com "R$", "plano" ou "assinar"; falha ao salvar volta o interruptor; profissional recebe `FORBIDDEN`; ligar com WhatsApp desconectado recebe `WHATSAPP_OFFLINE`; ligar com `locked` recebe `NOT_ALLOWED`.
- [ ] **2. Implementar** e rodar os dois arquivos do Vitest e `tests/unit/search-catalog*`. Esperado: PASS.
- [ ] **3. E2E:** conta liberada abre Ajustes, toca na linha, liga, muda Cancelar para "Sozinha", recarrega e tudo continua. Rodar com o motor do vidro e sem placa de vídeo. Conferir 390, 820 e 1280 px, claro e escuro, ao lado de "Agendamento online": mesmas peças, raio e espaçamento.
- [ ] **4. Commit:** `Agenda automática: tela em Ajustes`. Fechar e abrir o **PR 1**.
