# Remarcar com opções para a cliente — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a profissional vê todas as mensagens do pedido de remarcar, oferece vários horários numa mensagem e a resposta "2" da cliente remarca sozinha (ou avisa a profissional).

**Architecture:** tabela `reschedule_offers` + módulo `src/features/reschedule-offers/` (regras puras, envio, resposta, worker de expiração), no molde de `src/features/waitlist/answer.ts`. O inbound ganha um passo "offer de remarcar" antes do alvo do lembrete. O card `RescheduleOptions` vira seleção múltipla com dois botões.

**Tech Stack:** Next.js, TypeScript, Drizzle, Postgres (RLS), Vitest.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-21-remarcar-opcoes-design.md` · Prancha: `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-remarcar-opcoes.html`

## Global Constraints

- Roda depois do plano `2026-12-21-cancelar-pelo-whatsapp.md`, na mesma branch (`RescheduleOptions.tsx` e `inbound.ts` já mudaram lá).
- Migration `0155_reschedule_offers.sql`, só em banco local de teste. Nunca usar o `DATABASE_URL` do `.env.local` (produção).
- Textos exatos do spec (mensagem da oferta, rótulos "Perguntar à cliente (N horários)", "Remarcar direto", "Remarcar sozinho", "Me avisar para eu decidir").
- Máximo 4 horários por oferta; janela de 12 h (`ANSWER_WINDOW_HOURS`).
- UI com tokens do projeto (sem cor solta), seguindo a prancha.

## Review Focus

- Oferta enviada e, antes da resposta, a profissional remarca por outro caminho: a resposta "1" não pode mover de novo; a oferta vira `replaced` quando o horário muda (Task 3, teste db).
- Cliente responde "5" numa oferta de 3: conversa, oferta segue aberta, sem mover (Task 3).
- Cliente com oferta aberta e lembrete de outro horário aberto: o número vai para a pergunta mais nova (Task 3).
- Mesma resposta entregue duas vezes pelo webhook (duplicada): move uma vez só (Task 3, idempotência pelo update condicional `status = 'open'`).
- Horário oferecido que já passou quando ela responde: tratado como ocupado (Task 3).

---

### Task 1: ligar as mensagens da continuação ao horário e mostrá-las no card

**Files:** Modify `src/features/messaging/inbound.ts` (follow-up grava `messages.appointment_id = target.id`); Modify `loadRescheduleOptions` em `src/features/appointments/actions.ts` (devolve `messages: { body: string; at: Date }[]`, `direction = 'in'` do horário desde `reply_at`, até 10); Modify `RescheduleOptions.tsx` (lista de bolhas, destaque do trecho de data). Test: `tests/db/whatsapp-inbound.test.ts`, `tests/unit/reschedule-options-ui.test.tsx`.

**Interfaces:** Produces `loadRescheduleOptions(id) → { pref, options, durationMin, messages }`; `export function datePhrase(text: string, today: string): [number, number] | null` em `src/features/messaging/date-pref.ts` (posição do trecho que `parseDatePref` reconheceu).

- [ ] Teste db: "Vou precisar remarcar", "Desculpa", "Pode ser quinta feira?" → as três mensagens com `appointment_id` do horário; `reschedule_pref_date` = próxima quinta.
- [ ] Teste unit: `datePhrase("Pode ser quinta feira?", "2026-12-21")` → índices de "quinta feira"; texto sem data → null. UI: card renderiza as três bolhas na ordem.
- [ ] FAIL → implementar → PASS → commit `feat(remarcar): card mostra todas as mensagens da cliente`.

### Task 2: banco e regras puras da oferta

**Files:** Create `src/db/migrations/0155_reschedule_offers.sql` (+ entrada no journal do drizzle, se o projeto usar), Modify `src/db/schema.ts`, Create `src/features/reschedule-offers/rules.ts`. Test `tests/unit/reschedule-offers-rules.test.ts`, `tests/db/rls-*.test.ts` existente (incluir a tabela, se houver lista).

**Interfaces:** Produces em `rules.ts`:
- `offerText(service: string, slots: Date[], now: Date): string` (texto exato do spec; dia como "Qui 24/12").
- `pickOption(text: string, count: number): number | null` (só número sozinho 1..count, tolera espaço e ponto: "2", " 2 ", "2."; "2 ou 3", "5", "dois" → null).
- `validateSlots(slots: Date[], now: Date): Date[] | "EMPTY" | "TOO_MANY" | "PAST"` (sem repetidos, ordenados).

- [ ] Testes unit dos três com os casos acima e o texto exato do spec para 3 horários.
- [ ] Migration aplicada no banco de teste local; teste de RLS: outro tenant não lê a oferta.
- [ ] FAIL → implementar → PASS → commit `feat(remarcar): tabela e regras da oferta de horários`.

### Task 3: enviar a oferta e tratar a resposta

**Files:** Create `src/features/reschedule-offers/send.ts`, `answer.ts`, `expire.ts`; Modify `src/features/messaging/inbound.ts` (passo novo antes do alvo do lembrete, após a oferta da lista de espera); Modify `src/features/appointments/core.ts` (mudar horário marca ofertas abertas como `replaced`); registrar `expireRescheduleOffers` no worker existente (mesmo lugar de `sendDueRescheduleNotices`). Test `tests/db/reschedule-offers.test.ts`.

**Interfaces:**
- `sendRescheduleOffer(tx, tenantId, appointmentId, slots: Date[], port, now): Promise<"sent" | "queued_6h" | "no_whatsapp" | "opted_out" | "invalid">` — substitui oferta aberta anterior (`replaced`), grava `messages` kind `auto_reply` com o texto e `question_external_id`.
- `openRescheduleOfferFor(tx, clientId, quotedId, now)` e `answerRescheduleOffer(ctx, deps)`: com `pickOption` válido e `tenants.reschedule_offer_auto` → `moveAppointment(..., "now")` + `sendRescheduleNotice`; ocupado/passado ou modo avisar → `chosen` + push; update condicional em `status = 'open'`.
- `expireRescheduleOffers(tx, now): Promise<number>` — `open` com `question_at` > 12 h → `expired` + push "{Nome} não respondeu aos horários".

- [ ] Testes db: livre+auto → horário movido, aviso "foi remarcado" enviado, oferta `accepted`; ocupado → nada muda, `chosen`, push; modo avisar → `chosen`, push, nada move; "5" → nada; resposta duplicada → move uma vez; horário mudado antes → `replaced` e "1" não move; expiração; oferta vence lembrete aberto mais antigo; 21h–6h → `queued_6h` e sai às 6h.
- [ ] FAIL → implementar → PASS → commit `feat(remarcar): oferta de horários pelo WhatsApp e resposta com número`.

### Task 4: telas (card e Ajustes)

**Files:** Modify `RescheduleOptions.tsx` (seleção múltipla até 4, "+ Escolher outro dia e horário" abre o seletor de dia/hora já usado no Remarcar, botões "Perguntar à cliente (N horários)" e "Remarcar direto" — este só com 1 escolhido; oferta aberta mostra "Opções enviadas às hh:mm" e, se `chosen`, o horário escolhido com botão "Remarcar para este"); Create server action `offerRescheduleSlots(id, slots)` em `actions.ts`; Modify a tela de Ajustes › Mensagens (rádio do spec, salva `reschedule_offer_auto`). Test `tests/unit/reschedule-options-ui.test.tsx`, teste da action de Ajustes existente.

- [ ] Testes UI: com 1 escolhido os dois botões ativos; com 2+ só "Perguntar"; contador no rótulo; estado "Opções enviadas"; estado `chosen`.
- [ ] FAIL → implementar → PASS; `pnpm typecheck`, `pnpm lint`.
- [ ] Conferir a tela no navegador local (porta 3100, banco de teste) contra a prancha e anexar print ao PR.
- [ ] Commit `feat(remarcar): escolher vários horários e perguntar à cliente`.

### Task 5: fechamento

- [ ] Suíte unit + db tocados verdes; `graphify update .`; ficha de mensagens/agenda em `docs/modulos/` (tabela nova, worker, regra da resposta).
- [ ] Commit, push, atualizar o PR rascunho da branch com a parte nova e o aviso de que a migration 0155 precisa ir para produção antes do merge.
