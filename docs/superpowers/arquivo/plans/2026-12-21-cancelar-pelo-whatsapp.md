# Pedido de cancelar pelo WhatsApp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a cliente que responde "cancelar" aparece como "Quer cancelar" para a dona, a troca 2↔3 vale, e editar o horário sem aviso não manda um lembrete que esconde a remarcação.

**Architecture:** o status continua `reschedule_requested`; `appointments.cancel_asked_at` (coluna existente, sem migration) marca que o pedido é de cancelar. Um helper puro decide o rótulo; telas e notificações passam a usá-lo. A correção numérica compara a intenção (status + cancel_asked_at), não só o status.

**Tech Stack:** Next.js, TypeScript, Drizzle, Postgres, Vitest (tests/unit e tests/db).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-21-cancelar-pelo-whatsapp-design.md`

## Global Constraints

- Sem migration e sem status novo.
- Textos pt-BR exatos: "Quer cancelar" (etiqueta), "quer cancelar" (minúsculo na agenda do dia), "Pediu para cancelar." (card), "Cancelar" (ação principal do card de cancelar).
- Testes de banco rodam no Postgres local (`bubbly-local-db`, 127.0.0.1:5451) em banco próprio de teste; nunca no `DATABASE_URL` do `.env.local` (produção).
- Todo bug ganha teste que o reproduz antes da correção. Refatoração e comportamento em commits separados.
- Ao fim: `graphify update .` e atualizar a ficha do módulo de mensagens em `docs/modulos/`.

## Review Focus

- Pedido solto (sem lembrete) com intenção cancel: deve gravar `cancel_asked_at` também (Task 1, teste em tests/db/loose-request-inbound.test.ts).
- Resposta da noite guardada (`@cancel`, sai às 6h): `pending-rules` continua aceitando o status; o texto sai como cancelar (Task 1, teste em tests/unit/pending-rules.test.ts).
- Remarcar pela folha depois de um pedido de cancelar: `SCHEDULE_RESET` zera `cancel_asked_at` e a etiqueta volta a "Aguardando confirmação" (Task 2, teste em tests/db/reschedule.test.ts).
- Confirmar (1) depois de 3 dentro das 2 h: `cancel_asked_at` volta a null, status `confirmed` (Task 1).
- Cartão compacto da agenda e lista de Pendências mostram o mesmo rótulo que o card aberto (Task 2).

---

### Task 1: gravar e corrigir o pedido de cancelar no inbound

**Files:**
- Modify: `src/features/messaging/inbound.ts` (target/recent selecionam `cancelAskedAt`; `changes`; update de aplicação; passo `loose`)
- Modify: `src/features/messaging/pending-rules.ts` (helper de intenção)
- Test: `tests/db/whatsapp-inbound.test.ts`, `tests/db/loose-request-inbound.test.ts`, `tests/unit/pending-rules.test.ts`

**Interfaces:**
- Produces: `export function currentIntent(a: { status: string; cancelAskedAt: Date | null }): Intent | null` em `pending-rules.ts` (`confirmed`→"confirm", `reschedule_requested`+cancelAskedAt→"cancel", `reschedule_requested` sem→"reschedule", resto null).
- Produces: `Target` ganha `cancelAskedAt: Date | null`.

- [ ] **Step 1: testes que falham** em `whatsapp-inbound.test.ts`, novo `describe("pedido de cancelar")`:
  - `"3" ao lembrete grava cancel_asked_at` → status `reschedule_requested`, `cancel_asked_at` não nulo, mensagem com `intent = "cancel"`.
  - `"2" e depois "3" em 2 h troca para cancelar` → `cancel_asked_at` não nulo, a 2ª mensagem ligada ao horário com `intent = "cancel"`, push com título "… corrigiu a resposta: cancelar".
  - `"3" e depois "2" volta para remarcar` → `cancel_asked_at` null, intent `reschedule`.
  - `"3" e depois "1" confirma e limpa` → status `confirmed`, `cancel_asked_at` null.
  - Em `loose-request-inbound.test.ts`: pedido solto "quero cancelar" grava `cancel_asked_at`; "quero remarcar" deixa null.
  - Em `pending-rules.test.ts`: `currentIntent` nos quatro casos acima.
- [ ] **Step 2:** rodar os três arquivos; esperar FAIL nos novos.
- [ ] **Step 3:** implementar. `changes = !target.correction || currentIntent(target) !== plan.intent`. No update de aplicação: `cancelAskedAt: applied === "cancel" ? now : null`. No passo `loose`: idem com `asked`. Atualizar o comentário de `STATUS_FOR` (cancelar continua no mesmo status, marcado por `cancel_asked_at`).
- [ ] **Step 4:** rodar de novo; PASS, e a suíte inteira de `tests/db/whatsapp-inbound.test.ts` verde.
- [ ] **Step 5:** commit `fix(whatsapp): pedido de cancelar fica marcado e a troca 2↔3 vale`.

### Task 2: mostrar "Quer cancelar" onde hoje diz "Quer remarcar"

**Files:**
- Modify: `src/features/appointments/status-label.ts` (`Input` ganha `cancelAskedAt?: Date | null`)
- Modify: `AppointmentCard.tsx`, `AgendaDay.tsx`, `DepositAgenda.tsx`, `RescheduleOptions.tsx`, `main-action.ts`, `pendencias.ts`, `src/features/notifications/core.ts`, `src/features/calendar/data.ts` e quem monta os dados dessas telas (selecionar `cancelAskedAt`)
- Test: `tests/unit/appointment-status-label.test.ts`, `tests/unit/reschedule-options-ui.test.tsx`, `tests/db/reschedule.test.ts`

**Interfaces:**
- Consumes: `currentIntent` (Task 1).
- Produces: `statusLabel` devolve `{ text: "Quer cancelar", tone: "wait" }` quando `status = reschedule_requested` e `cancelAskedAt` preenchido. Os mapas locais de texto por status (AgendaDay, AppointmentCard, DepositAgenda) passam a usar `statusLabel` ou o mesmo teste.

- [ ] **Step 1: testes que falham**:
  - `statusLabel({status:"reschedule_requested", cancelAskedAt: new Date(), …})` → texto "Quer cancelar"; sem `cancelAskedAt` → "Quer remarcar".
  - `RescheduleOptions` com pedido de cancelar mostra "Pediu para cancelar." e o botão principal "Cancelar"; os horários sugeridos continuam visíveis.
  - `tests/db/reschedule.test.ts`: remarcar pela folha um horário com `cancel_asked_at` → coluna volta a null.
  - Notificações: com um pedido de cancelar, o sino diz "quer cancelar" (contagem separada de remarcar, se o código contar).
- [ ] **Step 2:** rodar; FAIL.
- [ ] **Step 3:** implementar. A ação principal do card (`main-action.ts`) para pedido de cancelar é "Cancelar" (abre a confirmação de cancelamento já existente).
- [ ] **Step 4:** rodar unit + db afetados; PASS. `pnpm typecheck` e `pnpm lint` limpos.
- [ ] **Step 5:** commit `feat(agenda): pedido de cancelar aparece como "Quer cancelar"`.

### Task 3: editar sem aviso dentro da janela do 1º aviso

**Files:**
- Modify: `src/features/messaging/reschedule-send.ts` (helper puro)
- Modify: `src/features/appointments/actions.ts` (ação de editar, linhas ~640–705) e, se precisar, `core.ts` (edição com `notice`)
- Test: `tests/unit/reschedule-rules.test.ts`, `tests/db/reschedule-notice.test.ts`

**Interfaces:**
- Consumes: `asFirstReminder` (já existe em `reschedule-send.ts`).
- Produces: `export function editNotice(chosen: RescheduleNotice, startsAt: Date, t: { first: boolean; hours: number | null }, now: Date): RescheduleNotice` — devolve `"now"` quando `chosen === "skip"` e `asFirstReminder({ status: "pending_confirmation", startsAt }, t, now)`; senão `chosen`.

- [ ] **Step 1: testes que falham**:
  - unit `editNotice("skip", daqui 3 h, {first:true, hours:24}, now)` → `"now"`; daqui 3 dias → `"skip"`; `first:false` → `"skip"`; `"now"` continua `"now"`.
  - db: editar o horário para daqui 3 h com "não avisar" → sai uma única mensagem `kind = reminder` com o texto de remarcação ("foi remarcado") e as opções 1/2/3; `reminder_sent_at` preenchido; o worker de lembretes, rodado logo depois, não manda outra.
  - db: editar para daqui 3 dias com "não avisar" → nenhuma mensagem.
- [ ] **Step 2:** rodar; FAIL.
- [ ] **Step 3:** aplicar `editNotice` na ação de editar antes de chamar a edição, lendo `first_reminder`/`reminder_hours` do tenant; quando virar `"now"`, mandar o aviso como já faz o caminho `notifyClient`. O toast da tela segue o resultado do aviso (sem texto novo).
- [ ] **Step 4:** rodar; PASS.
- [ ] **Step 5:** commit `fix(agenda): editar sem aviso perto do horário manda o aviso de remarcação, não um lembrete solto`.

### Task 4: fechamento

- [ ] Rodar `pnpm typecheck`, `pnpm lint`, `pnpm test` (unit) e os `tests/db` tocados; anotar saídas.
- [ ] `graphify update .`; atualizar a ficha de mensagens em `docs/modulos/` (regra do `cancel_asked_at`, correção 2↔3, editar sem aviso).
- [ ] Commit `docs(modulos): pedido de cancelar e editar sem aviso`.
- [ ] Push da branch `fix/cancelar-pelo-whatsapp` e PR rascunho para `main` com o cabeçalho de atribuição do projeto. Não fazer merge.
