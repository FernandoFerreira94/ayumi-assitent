# Tarefa 5: Entrada, fila e limites

**Files**
- Create: `src/features/agenda-ia/{route-rules.ts,inbox.ts,run.ts,context.ts,texts.ts}`
- Modify: `src/features/messaging/inbound.ts`, `src/worker/index.ts`
- Test: `tests/unit/agenda-ia-route.test.ts`, `tests/db/{agenda-ia-inbound,agenda-ia-run}.test.ts`

**Consumes:** `agentRuns`, `loadAgentConfig`, `openWindow`, `overBudget`, `AGENT_LIMITS` (Tarefa 1); `runProposal` (3); `runAgendaAgent`, `isPlainYes`, `guardReply` (4).

**Produces**
```ts
agentTakes(i: { on: boolean; known: boolean; guestsOn: boolean; step: "loose" | "reply"; intent: Intent | null; hasTarget: boolean;
  followUp: boolean; ambiguous: boolean; levels: Levels }): boolean;
enqueue(tx, tenantId, i: { phone: string; clientId: string | null; media: boolean; now: Date }): Promise<void>; // reply_due_at = now + 8 s
noteOwnerWrote(tx, tenantId, phone: string, now: Date): Promise<void>;
runDueConversations(deps: RunDeps, now: Date): Promise<{ done: number; failed: number }>;
startAgentLoop(deps: RunDeps): () => Promise<void>; // devolve o "parar", que espera a rodada em curso
```

**`agentTakes`:** falso se `!on`; sem cadastro, só com `guestsOn`; `followUp` e `ambiguous` seguem como hoje; `confirm` segue como hoje; `reschedule` ou `cancel` só se o nível não for `off`; sem alvo, verdadeiro.

**Decisões**
- Em `handleInbound`, o encaixe fica depois de SAIR, comprovante e ofertas, e antes de aplicar `loose` ou `reply`. Com a IA desligada, o caminho é idêntico ao de hoje.
- Quem não é cliente, com a chave ligada: mensagem recebida vai para `ai_guest_messages`; mensagem da dona guarda só número e hora. Com a chave desligada, nada é guardado.
- `notEchoOfAutoReply` passa a valer também para `kind = 'ai'`. Para não cadastrado, o eco é achado por `external_id` ou mesmo texto em até 2 min.
- O worker roda `runDueConversations` a cada 2 s, sem sobrepor rodadas, com até 5 conversas em paralelo. Só ele chama o modelo; o webhook continua rápido.
- Pega com `FOR UPDATE SKIP LOCKED` e empurra `reply_due_at` 2 min à frente. No fim, zera só se o valor ainda for o que ele gravou.
- Antes do modelo, em ordem: `agentRuns`; `state = 'ai'`; dona calada há 12 h; 20 por hora; 30 leituras por dia; `overBudget`; mês. Qualquer negativa encerra sem responder.
- Antes de enviar, relê: chegou mensagem nova, a dona escreveu ou assumiu, descarta. Proposta já gravada nunca é descartada.
- `openWindow` só conta quando há resposta a enviar; `silent` não conta. A primeira resposta da janela leva a apresentação.
- Segundo áudio ou segundo `misunderstood` seguido, ou precisar da sexta resposta: chama a pessoa.
- `failed`: texto de falha uma vez por conversa, `state = 'human'` e aviso.
- `booked` e `moved` usam `sendBookingNow` e `sendConfirmedRescheduleNotice`; os demais, `texts.ts`. Tudo da IA é gravado como `kind: "ai"`. Envio que falha chama a pessoa, sem repetir.

- [ ] **1. Testes (falham):**
  - `agentTakes`: uma linha por regra acima
  - IA desligada: a suíte atual de `inbound` e `loose-request` passa sem edição
  - três mensagens em 5 s geram uma chamada ao modelo com as três; webhook repetido não enfileira de novo
  - dona escreve durante a chamada: nada é enviado; eco da própria IA não a cala
  - rodada interrompida após pegar: volta em 2 min; se já tinha gravado, não grava de novo
  - "sim" não chama o modelo e gera 1 agendamento e 1 confirmação
  - 21ª resposta da hora, 31ª leitura do dia, orçamento estourado e 151ª conversa não respondem; o lembrete continua saindo
  - cliente com SAIR que pede horário recebe resposta
  - não cadastrado: chave desligada não grava nada; ligada, vira cliente só ao agendar
  - log capturado não contém o telefone nem o texto usados no teste
- [ ] **2. Implementar** e rodar os três arquivos e `tests/db/*inbound*`. Esperado: PASS.
- [ ] **3. Worker:** ligar o laço depois das filas e parar no `SIGTERM`. Subir com a chave geral desligada: nenhuma consulta ao modelo.
- [ ] **4. Commit:** `Agenda automática: entrada, fila e limites`. Fechar e abrir o **PR 2**.
