# Tarefa 7: Conversa e teste no app

**Files**
- Create: `src/features/agenda-ia/{conversation-actions.ts,test-actions.ts,ui/AgentBar.tsx,ui/TestSheet.tsx,ui/GuestList.tsx}`
- Modify: `src/features/messaging/{ChatSheet.tsx,actions.ts,store.ts}`, `src/features/agenda-ia/ui/AgentScreen.tsx`
- Test: `tests/db/agenda-ia-conversa.test.ts`, `tests/unit/agenda-ia-conversa.test.tsx`, `tests/e2e/agenda-automatica.spec.ts`

**Consumes:** `runAgendaAgent` (Tarefa 4), `runProposal` com `dryRun` (3), contexto de `context.ts` (5).
**Produces:**
```ts
takeOverAction(clientId: string): Promise<ActionResult>;   // state 'human', proposal nula, reply_due_at nulo
giveBackAction(clientId: string): Promise<ActionResult>;   // state 'ai', zera a espera de 12 h e os contadores de erro
testAgentAction(input: { history: HistoryItem[]; text: string; pending: Proposal | null }): Promise<ActionResult<{ text: string; pending: Proposal | null }>>;
```

**Decisões**
- Peças pela tabela "Peças de vidro" do README. A faixa da conversa não cobre o campo com o teclado aberto.
- Barra no topo da conversa, só com a IA ligada: "IA atendendo" com "Assumir conversa", ou "Você está atendendo" com "Devolver para a IA". Mensagem da IA leva "Pela IA".
- Dona envia pelo app: assume sozinha. Escreveu pelo celular: vale a regra das 12 h.
- "Testar a IA" abre sheet com faixa fixa "Teste: nada é gravado nem enviado". Usa a agenda de verdade como cliente novo; o "sim" roda com `dryRun` e responde "No WhatsApp, este horário seria marcado agora."
- `pending` volta do aparelho, então é validado com zod e conferido por `checkProposal`. No teste, `runProposal` recebe a proposta em vez de ler do banco.
- Teste: 30 mensagens por dia por conta, `ai_runs.is_test`, não gasta conversa do mês, entra no orçamento em dinheiro. Funciona com o interruptor desligado, mas exige conta `ready` e chave geral ligada.
- Primeira vez que liga: diálogo "Teste antes de ligar" com "Testar" (principal) e "Ligar agora".
- Com "não cadastrados" ligado, a tela lista quem está esperando resposta, com número e "Abrir no WhatsApp".

- [ ] **1. Testes (falham):** assumir durante a chamada impede o envio; devolver volta a responder mesmo com mensagem da dona há 1 h; profissional sem acesso à conversa recebe `FORBIDDEN`; teste não muda a contagem de linhas de `appointments`, `clients`, `messages` e `ai_usage`, nem chama a porta de WhatsApp; `pending` adulterado com serviço de outra conta é recusado; 31ª mensagem de teste é recusada.
- [ ] **2. Implementar** e rodar os dois arquivos. Esperado: PASS.
- [ ] **3. E2E:** abrir o teste, pedir horário com modelo falso, dizer "sim" e conferir que a agenda continua vazia. Teclado do iPhone não cobre o campo.
- [ ] **4. Commit:** `Agenda automática: conversa e teste`
