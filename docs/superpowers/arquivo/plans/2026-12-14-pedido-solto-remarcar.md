# Pedido solto de remarcar/cancelar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (um Sonnet executa e se autochecа: tsc, lint, testes; sem 2º revisor). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mensagem solta da cliente pedindo remarcar/cancelar vira pedido no horário (o 1º aviso não sai) e abre um alerta para a profissional que acompanha o status.

**Architecture:** Detecção por regra (`parseIntent`) no fim da escolha de alvo de `handleInbound`; reaproveita o status `reschedule_requested`, que `claimDue`/`claimNudges` já pulam. Alerta = host cliente no layout, cópia do padrão `ProofHost`, alimentado por uma consulta sem migration.

**Tech Stack:** Next.js (server actions), Drizzle + Postgres, Vitest (unit + db), React `<dialog>`.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-14-pedido-solto-remarcar-design.md`

## Global Constraints
- Sem IA/Haiku nesta feature; sem migration.
- Nenhuma mensagem automática para a cliente (silêncio por padrão).
- Base `main`; não tocar no código de envio dos avisos (`reminders/core.ts`, `nudge.ts`).
- Textos: "Bia quer remarcar" / "Bia quer cancelar" (primeiro nome); "O aviso de confirmação não sai enquanto você não resolver."; botões "Resolver em Pendências", "Ver conversa", "Manter o horário", "Decidir depois". Neutro ("o cliente" só se precisar de genérico).
- Fonte ≥ 16px nos botões; visual do `ProofHost`.
- Banco de teste só `_test` (nunca `.env.local`, que é produção).

## Review Focus
1. Cliente com 2 horários futuros escreve "preciso remarcar" → nada muda (teste na Task 2).
2. Dona escreveu há 3 h e cliente manda "quero cancelar" → nada muda (Task 2).
3. "2" sozinho sem lembrete → nada muda (Task 1 e Task 2).
4. Profissional remarca pelo app com o diálogo aberto em outra aba → item some na próxima carga (Task 3: lista vazia após `pending_confirmation`; Task 4: recarga por troca de página/visibilidade).
5. Pedido que veio por lembrete (`reminder_sent_at` preenchido) não entra no alerta novo (Task 3).

---

### Task 1: Regra pura da mensagem solta

**Files:**
- Create: `src/features/messaging/loose-request.ts`
- Test: `tests/unit/loose-request.test.ts`

**Interfaces:**
- Produces: `looseRequestIntent(text: string, media: boolean): "cancel" | "reschedule" | null` (usa `looksLikeAnswer`, `isOptionReply`, `parseIntent`).

- [ ] **Step 1: Teste falhando** — `it.each`:
  `"preciso remarcar"`→`"reschedule"`, `"não vou conseguir ir"`→`"reschedule"`, `"quero cancelar"`→`"cancel"`, `"vou sim"`→`null`, `"posso cancelar?"`→`null`, `"2"`→`null`, `"obrigada!"`→`null`, `"a".repeat(201)`→`null`; e `looseRequestIntent("preciso remarcar", true)`→`null`.
- [ ] **Step 2:** `npx vitest run tests/unit/loose-request.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar: `null` se mídia, `!looksLikeAnswer`, `isOptionReply`; senão `parseIntent(text)` e só devolve se for cancel/reschedule.
- [ ] **Step 4:** Rodar de novo → PASS.
- [ ] **Step 5:** Commit `feat(whatsapp): regra do pedido solto de remarcar/cancelar`.

### Task 2: Aplicar o pedido solto no `handleInbound`

**Files:**
- Modify: `src/features/messaging/inbound.ts`
- Test: `tests/db/loose-request-inbound.test.ts` (fixture própria, no molde de `tests/db/whatsapp-inbound.test.ts`: tenant, serviço, cliente Bia `+5511987655555`, agendamento futuro `pending_confirmation` **sem** `reminder_sent_at`; `deps = { portFor, push: null, now }`)

**Interfaces:**
- Consumes: `looseRequestIntent` (Task 1).
- Produces: `InboundResult` inalterado; com pedido solto aplicado devolve `{ handled: true, intent: "reschedule" | "cancel", appointmentId }`. Estado gravado: `appointments.status = 'reschedule_requested'`, `reply_at = now`; `messages.intent`/`appointment_id` na mensagem de entrada.

- [ ] **Step 1: Testes falhando**
  - `"pedido solto 'preciso remarcar' sem lembrete vira reschedule_requested, sem resposta à cliente"`: resultado `{handled:true,intent:"reschedule",appointmentId:A}`; status `reschedule_requested`; `reply_at` não nulo; `messages.intent='reschedule'` e `appointment_id=A`; `sent` vazio.
  - `"'quero cancelar' solto vira pedido (status reschedule_requested, intent cancel), não cancela"`.
  - `"com dois horários futuros nada muda"` (status segue `pending_confirmation`, intent null).
  - `"dona escreveu há 3 h (kind manual, out): nada muda"`.
  - `"'obrigada' e '2' soltos não mudam nada"`.
  - `"de madrugada (quiet.on = true) aplica igual e não envia nada"`.
  - `"depois do pedido solto o claimDue não pega o horário"`: `claimDue(tx, now, 72)` (via `withTenant`) não contém `A`.
- [ ] **Step 2:** `DATABASE_URL=<..._test> npx vitest run tests/db/loose-request-inbound.test.ts` → FAIL.
- [ ] **Step 3:** No `inbound.ts`, dentro da transação, depois do bloco "Pergunta velha" e antes das regras simples: se `!target && !ambiguous`, `looseRequestIntent(msg.text, !!msg.media)` não nulo e a dona não escreveu (`phone`/`manual`, saída) nas últimas `OWNER_QUIET_HOURS`, buscar horários da cliente `status in (pending_confirmation, confirmed)`, `starts_at > now`, `reminder_sent_at is null`, `awaiting_owner = false`, `public_hold_until is null` com `limit(2)`; só com exatamente 1 devolver um novo passo `{ kind: "loose", client, messageId, appointmentId, startsAt, intent }`. Fora da transação, tratar `loose`: update condicional (mesmo `starts_at` em ms e status aberto, como o update atual), gravar `intent`/`appointment_id` na mensagem, push com `pushTitle(name, intent, null, false, false)` e `url /agenda?conversa=<cliente>`; sem `ack`, sem `recordUnclear`.
- [ ] **Step 4:** Rodar o arquivo novo + `tests/db/whatsapp-inbound.test.ts` → PASS (o comportamento antigo não muda).
- [ ] **Step 5:** Commit `feat(whatsapp): pedido solto de remarcar/cancelar segura o aviso`.

### Task 3: Consulta do alerta e "Manter o horário"

**Files:**
- Create: `src/features/loose-requests/core.ts`, `src/features/loose-requests/actions.ts`
- Test: `tests/db/loose-requests.test.ts`

**Interfaces:**
- Produces:
  - `type LooseRequest = { appointmentId: string; clientId: string; clientName: string; serviceName: string; startsAt: Date; intent: "cancel" | "reschedule"; body: string; at: Date }`
  - `listLooseRequests(tx: Tx, now: Date): Promise<LooseRequest[]>` — `reschedule_requested`, `starts_at > now`, `reminder_sent_at is null`, com a última mensagem `direction='in'` e `intent in ('cancel','reschedule')` daquele horário (lateral); ordem por `at`.
  - `keepLooseRequest(tx: Tx, id: string): Promise<boolean>` — `status='pending_confirmation'`, `reply_at=null` só onde `status='reschedule_requested' and reminder_sent_at is null`.
  - Actions: `loadLooseRequests(): Promise<ActionResult<LooseRequest[]>>` (como `loadOpenProofs`) e `keepLooseRequestAction(id: string): Promise<ActionResult>` (com `writableOrReadOnly`, `revalidatePath("/pendencias")`).

- [ ] **Step 1: Testes falhando**
  - `"lista o pedido solto com intent, texto e cliente"`.
  - `"some quando a profissional remarca (pending_confirmation) ou cancela (cancelled)"`.
  - `"pedido que veio por lembrete (reminder_sent_at preenchido) não entra"`.
  - `"keepLooseRequest volta a pending_confirmation, zera reply_at e o claimDue volta a pegar"`; segunda chamada devolve `false`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar conforme as Interfaces.
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(pendencias): consulta do pedido solto e manter horário`.

### Task 4: Diálogo `LooseRequestHost`

**Files:**
- Create: `src/features/loose-requests/LooseRequestHost.tsx`, `src/features/loose-requests/text.ts`
- Modify: `src/app/(app)/layout.tsx` (montar ao lado do `<ProofHost />`)
- Test: `tests/unit/loose-request-text.test.ts`

**Interfaces:**
- Consumes: `loadLooseRequests`, `keepLooseRequestAction`, `LooseRequest` (Task 3).
- Produces: `looseRequestTitle(name: string, intent: "cancel" | "reschedule"): string` e `looseRequestWhen(serviceName: string, startsAt: Date, now: Date): string` (usar os formatadores de data do app, ex. `"Gel · sáb, 14/12 às 10:00"`).

- [ ] **Step 1: Teste falhando** — `looseRequestTitle("Bia Souza","reschedule")` = `"Bia quer remarcar"`; `"cancel"` = `"Bia quer cancelar"`; `looseRequestWhen` contém o serviço e `"10:00"`.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar `text.ts`. **Step 4:** PASS.
- [ ] **Step 5:** Host: copiar a estrutura do `ProofHost` (`<dialog>` + `useCloseOnHide`, fila, `sessionStorage` `"bubbly.looseRequests.later"`, recarga ao abrir, em `visibilitychange` com `RECHECK_MS = 2 * 60_000` e a cada mudança de `usePathname()`). Se o item atual sai da fila na recarga, fechar o diálogo. Conteúdo e botões exatamente como na spec; "Manter o horário" pede 2º toque ("Toque de novo para manter: o aviso de confirmação vai sair normal") e chama a action, com toast de sucesso/erro (`notify`). "Resolver em Pendências" e "Ver conversa" navegam e marcam como "depois" nesta sessão.
- [ ] **Step 6:** `npx tsc --noEmit && npm run lint` → sem erros. Print celular e desktop do diálogo (Playwright com dados de teste) para o usuário.
- [ ] **Step 7:** Commit `feat(pendencias): alerta do pedido solto ao abrir o app`.

### Task 5: Docs e índice

**Files:**
- Modify: `docs/modulos/whatsapp.md`, `docs/modulos/lembretes.md` (regra do pedido solto, alerta, sem migration)

- [ ] **Step 1:** Atualizar as fichas (seção curta "Pedido solto (14/12)").
- [ ] **Step 2:** `graphify update .`
- [ ] **Step 3:** Suíte: `npx vitest run` (unit + db com `_test`) → tudo verde.
- [ ] **Step 4:** Commit `docs: pedido solto de remarcar/cancelar` e push; PR pronto para revisão. Redeploy do **worker** e da web vem com o merge (sem migration).
