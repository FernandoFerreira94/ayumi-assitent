# Lista de espera: oferta pelo WhatsApp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a dona toca "Oferecer" numa vaga da lista de espera, o cliente recebe a oferta pelo WhatsApp e o sistema age pela resposta (agenda com sinal, mantém, muda o dia, tira da lista ou passa para a dona).

**Architecture:** a oferta é uma "pergunta em aberto" própria em `waitlist_offers` (migration 0133). Envio em `features/waitlist/offer.ts`; respostas em `features/waitlist/answer.ts` (regras puras em `answer-rules.ts`), chamadas pelo `messaging/inbound.handleInbound` antes da busca de lembretes. UI: botão no sino + folha de oferta, etiqueta na ficha, card + folha da fila em Vagas.

**Tech Stack:** Next.js (server actions), Drizzle + Postgres (RLS via `withTenant`), vaul (folhas), vitest (unit + `tests/db` com Postgres real), Haiku via `messaging/classify.ts`.

**Spec:** `docs/superpowers/specs/2026-12-10-lista-espera-oferta-whatsapp-design.md` (leia antes; textos exatos estão lá).

## Global Constraints
- Migration nova: `src/db/migrations/0133_waitlist_offer_whatsapp.sql` (0131/0132 são de outras branches; não usar). Só `alter table ... add column` com default/nulo; nunca apagar dados. Grants seguem o padrão de 0126 (`app_user`).
- Português BR, 1ª pessoa, textos neutros ("o cliente"). Textos de WhatsApp exatamente os do spec.
- IA só aplica com certeza ≥ `AI_MIN_CONFIDENCE` (0,9); só para texto livre, com `looksLikeAnswer`, IA ligada (`tenants.aiEnabled`) e dona sem escrever depois da pergunta (`ownerWroteSince`).
- Janela: resposta vale até `ANSWER_WINDOW_HOURS` (12 h) após `question_at`; `offered` só se `slot_start > now + 2 h`.
- Nunca logar texto de mensagem nem telefone (use `errCode`/`log`).
- UI: folhas vaul seguindo `AdaptiveSheet` (`sheetClass`, `SHEET_SCROLL` no miolo, nunca overflow na própria folha); títulos com `TileTitle`; fonte de campo ≥ 16px; loading/erro/sucesso visíveis (`notify`).
- Rodar `pnpm vitest run <arquivos>` do que mudou; testes de banco com `DATABASE_URL=postgres://postgres:postgres@localhost:5432/assist_test` (aplique `pnpm db:migrate` antes). `pnpm tsc --noEmit` sem erro novo (os de `PageProps` já existem); `pnpm eslint <arquivos>`.
- Commits pequenos, mensagem em português, terminando com:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e `Claude-Session: https://claude.ai/code/session_01TGS4We81hnBZz73oj1Yn9F`.

## Review Focus
1. Cliente responde "1" depois que a dona já agendou outra pessoa no horário: nada agendado por cima, texto TAKEN (teste em Task 3).
2. Cliente com lembrete aberto de outro horário E oferta aberta, respondendo "1" sem citar: vale a pergunta mais nova (teste em Task 3).
3. Dona escreveu ao cliente depois da oferta: resposta vira conversa, nada automático (teste em Task 3).
4. Cliente com SAIR ou sem telefone: Oferecer falha com erro claro e nada sai (teste em Task 2).
5. Webhook repetido (mesmo externalId): não agenda duas vezes (coberto pelo `recordMessage` duplicado; teste em Task 3).

---

### Task 1: Migration, schema e regras puras

**Files:**
- Create: `src/db/migrations/0133_waitlist_offer_whatsapp.sql`
- Modify: `src/db/schema.ts` (`waitlistOffers`)
- Create: `src/features/waitlist/answer-rules.ts`
- Modify: `src/features/messaging/store.ts` (`MessageKind` ganha `"waitlist"`)
- Test: `tests/unit/waitlist-answer-rules.test.ts`

**Interfaces:**
- Produces (schema): `waitlistOffers.stage: OfferStage` (default `'notified'`), `questionAt`, `questionExternalId`, `depositCents`, `serviceIds uuid[]` (nulo nas linhas antigas), `appointmentId`, `answeredAt`; índice `(tenant_id, stage, question_at)`.
- Produces (`answer-rules.ts`):
  - `type OfferStage = "notified" | "offered" | "declined" | "ask_day" | "accepted" | "taken" | "kept" | "changed" | "removed" | "handoff"`
  - `const OPEN_STAGES: OfferStage[] = ["offered", "declined", "ask_day"]`
  - `offerText(a: { clientName: string; date: string; time: string; service: string; depositCents: number | null }): string`
  - `TAKEN_TEXT, KEEP_OR_CHANGE_TEXT, KEPT_TEXT, ASK_DAY_TEXT, REMOVED_TEXT: string`; `changedText(weekdays: number[], shifts: string[]): string`
  - `parseOfferNumber(raw: string): 1 | 2 | null` (só o número sozinho, "1", "opção 1", "1." ; usa `isOptionReply`)
  - `parseWaitPref(raw: string): { weekdays: number[]; shifts: Shift[] } | null` (dias por extenso/abreviados, "fim de semana" = [0,6], "manhã/tarde/noite", "qualquer dia"; null se não achou nada)
  - `wantsOut(raw: string): boolean` ("pode tirar", "não quero mais", "me tira da lista")
  - `prefFromDatePref(p: DatePref): { weekdays: number[]; shifts: Shift[] } | null` (date → `weekdayOf`, period → shift)

- [ ] **Step 1: testes** em `tests/unit/waitlist-answer-rules.test.ts`:
```ts
expect(offerText({ clientName: "Ana Souza", date: "2026-12-11", time: "09:00", service: "Corte Cabelo", depositCents: 3000 }))
  .toBe("Oi, Ana! Abriu um horário na sexta, 11/12, às 9h para Corte Cabelo. Quer esse horário? Para garantir, peço um sinal de R$ 30,00.\n\n1 · Quero\n2 · Não posso");
expect(offerText({ ...same, depositCents: null })).toBe("Oi, Ana! Abriu um horário na sexta, 11/12, às 9h para Corte Cabelo. Quer esse horário?\n\n1 · Quero\n2 · Não posso");
expect(parseOfferNumber("1")).toBe(1); expect(parseOfferNumber("opção 2")).toBe(2); expect(parseOfferNumber("1 sim")).toBeNull();
expect(parseWaitPref("terça ou quinta de manhã")).toEqual({ weekdays: [2, 4], shifts: ["manha"] });
expect(parseWaitPref("só sábado")).toEqual({ weekdays: [6], shifts: [] });
expect(parseWaitPref("fim de semana à tarde")).toEqual({ weekdays: [0, 6], shifts: ["tarde"] });
expect(parseWaitPref("não sei ainda")).toBeNull();
expect(wantsOut("pode me tirar da lista")).toBe(true); expect(wantsOut("quero sim")).toBe(false);
expect(changedText([2, 4], ["manha"])).toBe("Anotado: ter/qui de manhã. Aviso quando abrir.");
expect(prefFromDatePref({ date: "2026-12-12", time: null, period: "tarde" })).toEqual({ weekdays: [6], shifts: ["tarde"] });
```
- [ ] **Step 2:** rodar, ver falhar.
- [ ] **Step 3:** implementar. `offerText` usa `openingPhrase` de `rules.ts` e `formatBRL` de `@/lib/money` (confira o nome real do helper de moeda no projeto). `changedText` usa `preferenceText`.
- [ ] **Step 4:** SQL 0133 (`alter table waitlist_offers add column ...`; `stage text not null default 'notified'`; check constraint com os 10 valores), schema Drizzle igual, `pnpm db:migrate` no banco de teste.
- [ ] **Step 5:** testes passando + `tests/db/waitlist-match.test.ts` ainda verde. Commit `feat(lista-espera): oferta pelo WhatsApp: tabela e regras`.

### Task 2: Enviar a oferta (servidor)

**Files:**
- Create: `src/features/waitlist/offer.ts` (server-only)
- Modify: `src/features/waitlist/actions.ts`
- Test: `tests/db/waitlist-offer.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `offerDraft(tx: Tx, entryId: string, date: string, time: string): Promise<ActionResult<{ clientName: string; service: string; serviceIds: string[]; totalCents: number; depositDefaultOn: boolean; suggestedDepositCents: number; preview: string }>>`
  - `sendOffer(tenantId: string, input: { entryId: string; date: string; time: string; depositCents: number | null }, deps: { portFor: (instance: string) => MessagingPort | null; now: Date }): Promise<ActionResult<{ offerId: string }>>`
  - actions: `offerDraftAction(raw)` e `offerWaitlistSlotAction(raw)` (zod: uuid, `isDateStr`, HH:MM, depositCents inteiro 0..10_000_000 ou null), `revalidatePath("/clientes")` e `"/vagas"`.
- Regras de `sendOffer`: entrada `waiting` e não vencida (`NOT_FOUND`); horário livre por `loadFreeSlots` com duração = soma dos serviços + maior `bufferMin` (`SLOT_TAKEN`); cliente sem telefone (`NO_PHONE`), com SAIR (`CLIENT_OPTED_OUT`); sem instância/porta (`WHATSAPP_OFFLINE`). Erros de porta → `sendFailReason` (offline/rejected/transient → códigos existentes de `lib/errors`). Sucesso: `recordMessage` kind `waitlist` com `externalId`; upsert em `waitlist_offers` (`entry_id, slot_start`) com `stage='offered'`, `question_at=now`, `question_external_id`, `deposit_cents`, `service_ids`; outras ofertas abertas da mesma entrada viram `kept`.

- [ ] **Step 1: testes** (Postgres real, padrão de `tests/db/waitlist-match.test.ts`, porta falsa que guarda `{ to, body }` e devolve `{ id: "wamid-1" }`):
  - `envia o texto da oferta e grava offered` → corpo igual a `offerText(...)`, linha com `stage='offered'`, `question_external_id='wamid-1'`, `messages.kind='waitlist'`.
  - `horário ocupado devolve SLOT_TAKEN e não envia`.
  - `cliente com SAIR devolve CLIENT_OPTED_OUT e não envia`; `sem telefone devolve NO_PHONE`.
  - `segunda oferta da mesma entrada fecha a primeira como kept`.
  - `offerDraft liga o sinal quando algum serviço tem deposit_required e sugere depositPct do total`.
- [ ] **Step 2:** rodar, falhar. **Step 3:** implementar. **Step 4:** passar. **Step 5:** commit `feat(lista-espera): oferecer a vaga pelo WhatsApp`.

### Task 3: Ler a resposta do cliente

**Files:**
- Create: `src/features/waitlist/answer.ts` (server-only)
- Modify: `src/features/messaging/inbound.ts` (ponto: logo depois do bloco do comprovante, antes de "Alvo da mensagem")
- Test: `tests/db/waitlist-answer.test.ts`

**Interfaces:**
- Consumes: Tasks 1–2; `classifyReply`, `extractDatePref` vêm de `InboundDeps.classify` / `InboundDeps.extractDate`; `insertAppointment`, `markBooked`, `sendBookingMessage`, `syncAppointmentSafe`, `sendToAll`.
- Produces:
  - `type OpenOffer = { id: string; entryId: string; stage: "offered" | "declined" | "ask_day"; slotStart: Date; questionAt: Date; serviceIds: string[]; depositCents: number | null }`
  - `openOfferFor(tx: Tx, clientId: string, quotedId: string | null, now: Date): Promise<OpenOffer | null>` (citada por `question_external_id` vale mesmo fora da ordem; senão a mais nova aberta na janela)
  - `offerBeatsReminder(tx: Tx, clientId: string, offer: OpenOffer, quotedId: string | null, now: Date): Promise<boolean>` (citou a oferta → true; citou outra coisa → false; sem citação → `offer.questionAt` > maior `reminder_sent_at`/`nudge_sent_at` dos lembretes abertos do cliente)
  - `answerOffer(ctx: { tenantId: string; instance: string; client: { id: string; name: string; phone: string }; offer: OpenOffer; text: string; media: boolean; aiEnabled: boolean; aiRules: string | null }, deps: InboundDeps & { now: Date }): Promise<void>`
- Em `handleInbound`: dentro da transação, `const offer = await openOfferFor(...)`; se `offer && !(await ownerWroteSince(tx, cli.id, offer.questionAt)) && (await offerBeatsReminder(...))` → `return { kind: "offer", client: cli, messageId, offer } as const`; fora da transação chama `answerOffer` e devolve `{ handled: true, intent: null, appointmentId: null }`. Dona escreveu depois → segue o fluxo antigo (vira conversa).
- Máquina de estados: ver spec "Resposta". Cada resposta automática por `sendAutoReply`-equivalente (exporte o existente de `inbound.ts` ou crie `replyToClient` em `answer.ts` com o mesmo comportamento) gravada como `auto_reply`; nova pergunta atualiza `question_at` e `question_external_id`. Contador: no máximo 3 respostas automáticas por oferta (conte `messages` `auto_reply` do cliente desde a 1ª `question_at`); acima disso → `handoff`.
- Push à dona (`deps.push`, `sendToAll`, tag `waitlist-answer`, url `/vagas`): aceitou (`"{Nome} aceitou {openingLabel}"`), taken (`"{Nome} quis {openingLabel}"` / `"Já estava ocupado. Continua na lista."`), changed (`"{Nome} mudou para {preferenceText}"`), removed (`"{Nome} saiu da lista de espera"`), handoff (`"{Nome} respondeu a oferta: confira a conversa"`).

- [ ] **Step 1: testes** (Postgres real; porta falsa; `classify` falso; push falso):
  - `"1" agenda, tira da fila, manda a mensagem de agendamento e avisa a dona` (appointment criado no horário, `deposit_requested_cents` = `deposit_cents`, entrada `booked`, oferta `accepted`).
  - `"1" com o horário já ocupado responde TAKEN e não agenda` (Review Focus 1).
  - `"quero sim!!" com IA confirm 0,95 aceita; com 0,7 vira handoff sem resposta`.
  - `"não vai dar" (IA cancel 0,95) pergunta KEEP_OR_CHANGE`; depois `"1"` → `kept` + KEPT; ou `"2"` → `ask_day` + ASK_DAY, e `"terça ou quinta de manhã"` → entrada `weekdays=[2,4]`, `shifts=['manha']`, `changed` + texto CHANGED.
  - `"pode me tirar da lista"` em `declined` → entrada `removed` + REMOVED.
  - `ask_day` sem regra: `extractDate` falso devolve sábado à tarde → `changed`; devolvendo null → `handoff`.
  - `lembrete aberto mais novo que a oferta: "1" vai para o lembrete` e `oferta mais nova: "1" vai para a oferta` (Review Focus 2).
  - `dona escreveu depois da oferta: nada automático` (Review Focus 3).
  - `mesma mensagem duas vezes (mesmo externalId) agenda uma vez só` (Review Focus 5).
  - `resposta 13 h depois da oferta não é tratada`.
- [ ] **Step 2–4:** falhar, implementar, passar; rodar também `tests/db/whatsapp-inbound.test.ts` (não pode quebrar).
- [ ] **Step 5:** commit `feat(lista-espera): resposta do cliente à oferta (1/2 e IA)`.

### Task 4: Sino e folha "Oferecer a vaga"

**Files:**
- Create: `src/features/waitlist/OfferSheet.tsx`
- Modify: `src/features/notifications/NotificationsSheet.tsx` (bloco `aviso.waitlist`), `src/features/notifications/core.ts` (`waitlistAvisos` recebe a situação da oferta), `src/components/nav/NotificationBell.tsx` (carrega a situação)
- Test: `tests/unit/waitlist-avisos.test.ts`, `tests/unit/offer-sheet.test.tsx` (padrão de `tests/unit/whatsapp-card.test.tsx`)

**Interfaces:**
- Consumes: `offerDraftAction`, `offerWaitlistSlotAction` (Task 2).
- Produces: `OfferSheet({ open, onOpenChange, entries: { id: string; clientName: string; days: number }[], date, time, onSent })`; `waitlist` do aviso ganha `offer?: { stage: OfferStage; at: string } | null`.
- Botões do aviso: "Agendar" (tint) + "Oferecer" (primário). Com oferta aberta: hint "Oferta enviada há X min" e botão "Oferecer" vira "Ver oferta" (abre a folha em leitura com "Oferecer a outra pessoa" quando houver mais na fila). "Abrir no meu WhatsApp" na folha chama o `openConversation(clientId, chatText)` de hoje.
- Folha: `TileTitle` com `send`; pílula com data/hora/serviço; lista "Para quem" (1º da fila marcado); chave "Pedir sinal ao confirmar" (`Switch`) com o valor editável em máscara de dinheiro (campo ≥ 16px) só quando ligada; prévia em balão; botão "Enviar pelo WhatsApp" com spinner; sucesso `notify.success("Oferta enviada para Ana")`; erro com `messageFor(code)`.
- [ ] Steps: teste do aviso (`waitlistAvisos` com `offer` mostra "Oferta enviada há 3 min"), teste da folha (renderiza prévia do `offerDraftAction` mockado, chave desliga o valor, Enviar chama a action com `depositCents: null` quando desligada), implementar, passar, commit `feat(lista-espera): oferecer pelo sino`.

### Task 5: Fila em Vagas e situação na ficha

**Files:**
- Create: `src/features/waitlist/WaitlistQueueSheet.tsx`, `src/features/waitlist/WaitlistCard.tsx`
- Modify: `src/features/waitlist/core.ts` (`listQueue`), `src/app/(app)/vagas/page.tsx`, `src/features/clients/ClientRow.tsx` (card da lista de espera mostra etiqueta), `src/features/clients/actions.ts` (se o card da ficha vem dali)
- Test: `tests/db/waitlist-queue.test.ts`, `tests/unit/waitlist-queue-sheet.test.tsx`

**Interfaces:**
- Produces: `listQueue(tx: Tx, now: Date): Promise<{ id: string; clientId: string; clientName: string; services: string; preference: string; source: "owner" | "public"; createdAt: Date; offer: { stage: OfferStage; at: Date } | null }[]>` (só `waiting` não vencidas, mais antigas primeiro; `offer` = a mais recente com `stage != 'notified'`).
- Etiquetas: `offered` → "Oferta enviada" (âmbar `tag w`); `declined`/`ask_day` → "Respondendo"; `kept`/`notified`/null → "Esperando"; `changed` → "Mudou o dia"; `taken` → "Esperando".
- Card no topo de `/vagas` (só se houver alguém): `IconTile hourglass lavender`, "Lista de espera", linha "N pessoas · M ofertas esperando resposta", número grande à direita; abre a folha. Folha: linhas com inicial, nome, serviço · preferência (· "pelo link" se `public`), etiqueta; toque no nome abre a ficha (`/clientes?c=<id>` ou o host já usado pelo sino; confira `ConversationHost`/ficha); "Tirar" por linha (`removeFromWaitlistAction`); "+ Adicionar à lista" abre `LetterPicker` de clientes e depois `WaitlistSheet` com `serviceChoices`.
- [ ] Steps: teste `listQueue` (ordem, vencida fora, etiqueta da oferta mais recente), teste da folha (vazia não mostra card; Tirar chama action), implementar, passar, commit `feat(lista-espera): fila em Vagas`.

### Task 6: Fichas de módulo e revisão final

**Files:** `docs/modulos/vagas.md`, `docs/modulos/whatsapp.md` (seção "Silêncio por padrão": nova pergunta em aberto = oferta da lista), `docs/modulos/avisos-push.md`.
- [ ] Atualizar as fichas (tabela, stages, ordem no `handleInbound`, pushes). Rodar `pnpm vitest run tests/unit tests/db/waitlist-* tests/db/whatsapp-inbound.test.ts`, `pnpm tsc --noEmit`, `pnpm eslint src/features/waitlist src/features/messaging/inbound.ts src/features/notifications`. Commit `docs(lista-espera): fichas atualizadas`.
