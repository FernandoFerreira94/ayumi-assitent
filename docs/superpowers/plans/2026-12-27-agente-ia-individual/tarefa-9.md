# Tarefa 9: Piloto e venda

Cada etapa só começa com o ok do Fernando.

- [ ] **1. Conta WebCode.** Liberar só ela, ligar a chave geral e conversar de um segundo número: agendar, remarcar dentro e fora do prazo, cancelar, sinal, áudio, "quero falar com uma pessoa" e assunto pessoal. Conferir push no aparelho.
- [ ] **2. Piloto.** 3 a 5 contas por 2 semanas. Olhar toda semana: conversas, agendamentos feitos, vezes que chamou a pessoa, erros e custo por conversa (`ai_runs`). A dona é avisada de que pode desligar quando quiser.
- [ ] **3. Critério para vender:** nenhuma conversa pessoal respondida, nenhuma ação errada, custo médio até R$ 0,12 por conversa e conversas que batem em 5 respostas abaixo de 10%. Se passar de 10%, decidir com o Fernando entre subir o limite ou o preço.
- [ ] **4. Venda (PR 4).** Em `plans.json`, trocar `autoAgendaAvailable: true/false` por `autoAgendaPlans: ["individual"]`, para não liberar a Empresa junto. Expor `autoAgendaAvailableFor(planId: PlanId): boolean` em `plans.ts` e usar em `billing/actions.ts`, `AdjustPlanSheet`, `MyPlan`, site e na tela da Tarefa 2.
  Testes: Individual compra e a assinatura gravada deixa a conta `ready`; Empresa recebe recusa; assinatura cancelada volta a `locked` no fim do período e a IA para; no iPhone não aparece preço. Atualizar `site-plan-choice` e `billing-actions`, `node scripts/site-planos.mjs --check`, guia do suporte e Recursos.
- [ ] **5. Commit:** `Agenda automática à venda no Individual`

A cobrança depende de `BILLING_ENABLED`, que tem decisão própria.
