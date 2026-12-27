# Tarefa 6: Avisos e Pendências

**Files**
- Create: `src/features/agenda-ia/notify.ts`
- Modify: `src/features/appointment-history/{push-run.ts,changes.ts}`, `src/features/public-booking/{approval.ts,actions.ts,bell.ts}`, `src/features/notifications/core.ts`, `src/features/appointments/pendencias.ts`, `src/features/appointments/AppointmentCard.tsx`, `src/app/(app)/pendencias/page.tsx`, `src/components/nav/NotificationBell.tsx`, `src/worker/index.ts`
- Test: `tests/db/{agenda-push-run,agenda-bell,public-awaiting-owner}.test.ts` (casos novos), `tests/db/agenda-ia-notify.test.ts`

**Consumes:** `ai_request_at`, `ai_conversations.notify_at`, `ai_usage` (Tarefa 1); `runProposal` (3).
**Produces:** `sendAgentAlerts(push: PushPort, now: Date): Promise<PushRun>`, na fila de 1 min que já roda `runAgendaChangePush`.

**Decisões**
- `runAgendaChangePush` e o sino passam a aceitar autor `ai`. O texto usa "Pela IA". Vale o silêncio que já existe (`mayRingNow`).
- Horário em `awaiting_owner`: título "{Nome} quer um horário" e abre `/pendencias`. Pedido de remarcar ou cancelar: "{Nome} quer remarcar" ou "{Nome} quer cancelar", uma vez.
- Chamou a pessoa: "{Nome} precisa de você na conversa", abre `/agenda?conversa={id}`. Sem cadastro: "Alguém novo precisa de você", abre a tela da Agenda automática.
- 80%: "A IA já atendeu 120 de 150 conversas". 100%: "A IA parou até 1º de {mês}". Uma vez por mês cada.
- `approvePublicBooking`, `refusePublicBooking`, a action e o sino aceitam `booked_via` `public` e `ai`. Depois da decisão, o cliente é avisado pelo mesmo caminho do link.
- Selo "Pela IA" no cartão (`booked_via = 'ai'` ou `ai_request_at`), com a mesma peça dos selos que já existem. Aprovar e Recusar continuam com os botões atuais de Pendências.

- [ ] **1. Testes (falham):** agendamento da IA às 23h para amanhã 14h toca às 6h; para 8h toca na hora; `awaiting_owner` da IA aparece em Pendências e no sino, e aprovar confirma e avisa o cliente; recusar libera o horário e avisa; pedido fora do prazo aparece com "Pela IA"; 80% e 100% saem uma vez mesmo com duas rodadas; aviso do link continua igual.
- [ ] **2. Implementar** e rodar os quatro arquivos. Esperado: PASS.
- [ ] **3. Commit:** `Agenda automática: avisos e Pendências`
