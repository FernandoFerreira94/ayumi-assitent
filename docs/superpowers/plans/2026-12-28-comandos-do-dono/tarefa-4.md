# Tarefa 4: confirmar e fazer

**Files:**
- Create: `src/features/comandos-dono/texts.ts`, `src/features/comandos-dono/requests.ts` (banco), `src/features/comandos-dono/handle.ts`, `src/features/comandos-dono/deps.ts`
- Modify: `src/features/bolha/handle.ts`, `src/app/api/whatsapp/bolha/route.ts`
- Test: `tests/unit/comandos-dono-handle.test.ts`, `tests/unit/bolha-handle.test.ts`, `tests/unit/bolha-route.test.ts`, `tests/db/comandos-dono.test.ts`

**Interfaces**
- Consumes: tudo de Produces das tarefas 1 a 3; `NoticeDeps` (`claim`, `release`, `optedOut`, `port`) de `suporte-ia/notice-db`; `notifyOwner`; `logSupportRun`.
- Produces:
```ts
// Em BolhaDeps. `null` = não é comando: segue o caminho normal
owner?: { matches(phoneDigits: string): Promise<boolean>; run(i: { phone: string; text: string; messageId: string; history: HistoryItem[] }): Promise<{ text: string; ai: boolean } | null> };
// requests.ts
openRequest(i: { messageId: string; phone: string; form: Form; status: "draft" | "pending"; now: Date }): Promise<void>  // fecha o aberto e cria outro
currentRequest(phone: string, now: Date): Promise<{ id: string; form: Form; status: "draft" | "pending" } | null>      // vencido vira expired
takePending(id: string, now: Date): Promise<boolean>   // pending → done, atômico
usedToday(now: Date): Promise<{ grants: number; welcomes: number }>
```

**Ordem em `run`:** pedido `pending` e `isYes` → fazer; aberto e `isNo` → cancelar ("Tudo bem, não fiz nada."); senão `interpretOwner` → `checkForm` → pergunta (`draft`), confirmação (`pending`) ou, se for só salvar, faz na hora. Pedido vencido com `isYes` → "Esse pedido passou do tempo. Me manda de novo?". `isYes` sem nenhum pedido → `null`.

**Ao fazer:** transação com `takePending`, `upsertLead` e dias (`setTrialEnd` se a conta existe, senão `reserveGrant`), mais `admin_audit_log` com `owner_wa_done` ("Fez um pedido do dono pelo WhatsApp") e o id do pedido. **Depois do commit**, as boas-vindas, com `claim` de id `notice:boas_vindas_lead:<id do pedido>`. Por fim `notifyOwner`, sem dado pessoal: "Comando pelo WhatsApp: 30 dias grátis e 1 mensagem".

- [ ] **1. Testes que falham** (dependências em memória, no molde de `bolha-handle.test.ts`):
  - "exemplo completo": o texto do desenho gera a confirmação exata e nada é gravado; "sim" grava 30 dias, envia 1 mensagem com o texto exato do desenho e responde "Feito! Contato salvo, 30 dias reservados e boas-vindas enviadas."
  - "dois sim ao mesmo tempo": 1 liberação, 1 envio.
  - "sim, mas 15 dias": nova confirmação com 15, nada feito.
  - "sim sem pedido" e "sim depois de 15 min": nada feito.
  - "só salvar": sem confirmação, "Salvei: Maria Júlia, (11) 98888-7777."
  - "conta existente": a confirmação mostra a data final do teste; recusa `subscribed` responde "Essa conta já tem assinatura. Para dar cortesia, use o Admin." e não abre pedido.
  - "texto das boas-vindas": as três variações do desenho (conta nova com dias, sem dias, conta existente).
  - "telefone com mais de uma conta": pede o e-mail da conta.
  - "envio recusado": "Contato salvo e 30 dias reservados, mas esse número não tem WhatsApp." Tempo esgotado: "... mas não sei se a mensagem saiu. Confira a conversa." PARAR: "... mas essa pessoa pediu para não receber mensagens."
  - "11ª liberação no dia": "Já foram 10 liberações hoje. Use o Admin ou tente amanhã."
  - "modelo fora do ar": "Não consegui entender agora. Me manda de novo?"; nada feito.
  - `handleBolha`: outro telefone com o mesmo texto segue para o suporte e `run` não é chamado; o dono em atendimento humano ou com PARAR ainda dá comandos; `null` cai no caminho normal; `matches` que lança vale `false`.
  - Banco: `takePending` em paralelo devolve um `true` só; `message_id` repetido não cria outro pedido.
- [ ] **2.** `pnpm vitest run tests/unit/comandos-dono-handle.test.ts tests/unit/bolha-handle.test.ts tests/unit/bolha-route.test.ts tests/db/comandos-dono.test.ts`: FAIL.
- [ ] **3. Implementar.** Em `handleBolha`, o desvio vem depois do `saved.inserted` e antes de PARAR e do atendimento humano, só para texto. A resposta sai sem a apresentação (`ownWords`) e como `ai` ou `fixed`, conforme `ai`. Teto global de IA estourado: `run` não chama o modelo e devolve o texto de modelo fora do ar. Independe da chave da IA de suporte. A pergunta de confirmação termina em "Posso fazer?".
- [ ] **4.** Mesmo comando: PASS. Commit `feat(suporte): Bubbly atende os comandos do dono`.
