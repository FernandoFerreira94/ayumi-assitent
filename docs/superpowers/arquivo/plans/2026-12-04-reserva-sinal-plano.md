# Reserva aguardando pagamento, pagamento total e link agendado · Plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Horário com sinal/pagamento pedido e não pago vira "Reservado" e pode ser trocado com a escolha da dona; o pedido aceita 100%; o link de pagamento pode sair num dia e hora escolhidos.

**Architecture:** "Reservado" é derivado (regra pura `isReserved`), sem status novo. Trocar uma reserva = cancelar + inserir/mover **na mesma transação**, com nova checagem de pagamento. Link agendado = colunas em `appointments` (migration 0093) e uma rodada nova no `runReminders` do worker, no padrão de `booking_retry_at`/`cancel_notice_at`.

**Tech Stack:** Next.js (server actions), Drizzle + Postgres (RLS por `withTenant`), vitest (unit + db), Playwright (e2e iphone-15 e desktop), pg-boss worker.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-reserva-sinal-design.md` (cópia em `/mnt/project-files/reserva-sinal/`). Prancha: `Projetos\bubbly\prancha-reserva-sinal.html`.

## Global Constraints

- Base: `origin/main`. Worktree no PC `C:\Users\ferna\Desktop\WebCode\Projetos\ayumi-reserva-sinal`, branch `claude/project-thread-duhmug`. Nunca usar `.env.local` (é produção). Testes só em Postgres local `_test` (container `bubbly-reserva-pg`, porta 55493).
- Migration única: `src/db/migrations/0093_deposit_link_schedule.sql`. Só colunas novas, nulas, nenhum dado muda. Merge na main só com ok escrito do usuário na thread.
- Textos em pt-BR neutros ("o cliente"/primeiro nome); "estabelecimento"; sem "responder SAIR"; sem 1/2/3 em mensagem de cobrança.
- UI: diálogo/folha (nunca página), fonte ≥16px em campos, cores do app (`--wait`/`--wait-bg` para Reservado), sem bloco novo onde uma cor/palavra basta (regra de leveza). Prancha aprovada é a referência visual.
- Palavras: "Reservado" (rótulo), "Reservado · aguardando pagamento" (selo do cartão), "Pagamento total" quando o pedido cobre o total, "sinal" nos demais.
- Ações que mudam agenda continuam com `lockTenant` + `overlapsBlock` + constraint `appointments_no_overlap`.
- Toda folha mostra carregando, erro e sucesso (toast Sonner no topo).
- Ao terminar: atualizar `docs/modulos/agenda.md`, `carteira.md`, `lembretes.md` (seções novas datadas 04/12).

## Review Focus

1. **Cliente paga enquanto a dona decide** (aviso aberto, depois "Cancelar reserva e agendar"): o servidor recusa com `RESERVATION_PAID` e nada é cancelado. Teste db em Task 5.
2. **Duas reservas, ou reserva + atendimento confirmado, cobrindo o mesmo horário novo:** o chip não oferece troca (só aparece quando a única coisa no caminho é UMA reserva) e o servidor devolve `SLOT_TAKEN`. Testes em Task 4 e Task 5.
3. **Link agendado para um horário que foi remarcado/cancelado/pago antes da data:** o worker não manda nada; remarcar para antes da data limpa o agendamento. Testes em Task 8 e Task 9.
4. **1º aviso cai antes da data do link:** não sai nem lembrete nem "Sinal pendente" para esse horário até o link sair; e nas 12 h seguintes ao link, "Sinal pendente" não sai. Teste em Task 8.
5. **Pedido total pago pelo Mercado Pago:** além de confirmar, marca `paid_at` + forma (quitado) e o selo vira "Pago adiantado". Teste em Task 2.

---

### Task 1: Migration 0093 e regras puras

**Files:**
- Create: `src/db/migrations/0093_deposit_link_schedule.sql`
- Modify: `src/db/schema.ts` (tabela `appointments`, perto de `depositRequestedCents`, linha ~277)
- Create: `src/features/appointments/reservation.ts`
- Create: `src/features/payments/link-schedule.ts`
- Test: `tests/unit/reservation.test.ts`, `tests/unit/link-schedule.test.ts`, `tests/db/payments-schema.test.ts` (acrescentar caso)

**Interfaces:**
- Produces:
  - Colunas `appointments.deposit_link_at timestamptz null`, `appointments.deposit_link_sent_at timestamptz null`; índice parcial `appointments_deposit_link_due on appointments (deposit_link_at) where deposit_link_at is not null`. Schema: `depositLinkAt`, `depositLinkSentAt`.
  - `isReserved(a: { status: string; startsAt: Date; depositRequestedCents: number | null; paidCents: number }, now: Date): boolean`
  - `isFullRequest(requestedCents: number | null | undefined, priceCents: number): boolean` (pedido ≥ valor do atendimento)
  - `depositWord(full: boolean): { noun: "sinal" | "pagamento"; Noun: "Sinal" | "Pagamento" }`
  - `LINK_HOURS = ["09:00", "12:00", "18:00"] as const`, `LINK_MIN_LEAD_MS = 15 * 60_000`
  - `parseLinkSchedule(date: unknown, time: unknown, appointmentDate: string, now: Date): Date | null | "invalid"` (vazio = null; data ≥ hoje e < dia do horário, hora HH:MM, instante ≥ now + 15 min; usa `toInstant` de `@/lib/dates` no fuso America/Sao_Paulo; resultado passa por `nextSendable`)
  - `linkScheduleStillValid(linkAt: Date, startsAt: Date): boolean` (dia do link, no fuso do estúdio, é antes do dia do horário)

- [ ] **Step 1: Testes que falham**
  - `reservation.test.ts`: `isReserved` true para pending + pedido 3000 + pago 0 + futuro; false para `confirmed`; false com pago 3000; false sem pedido; false no passado. `isFullRequest(12000, 12000)` true, `(3000, 12000)` false, `(null, 12000)` false. `depositWord(true).noun === "pagamento"`.
  - `link-schedule.test.ts` (now = 2026-12-04T17:00Z, horário em "2026-12-14"): `("2026-12-09","09:00")` → instante 12:00Z; vazio → null; `("2026-12-14","09:00")` → "invalid" (mesmo dia); `("2026-12-03","09:00")` → "invalid"; `("2026-12-04","14:05")` (5 min) → "invalid"; hora "9h" → "invalid". `linkScheduleStillValid(9/12 09:00, 14/12 10:00)` true; `(14/12 09:00, 14/12 18:00)` false.
  - `payments-schema.test.ts`: as duas colunas existem e aceitam null.
- [ ] **Step 2:** `npx vitest run tests/unit/reservation.test.ts tests/unit/link-schedule.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Migration (cabeçalho em comentário no estilo da 0091, explicando que nenhuma linha muda), schema e os dois módulos puros.
- [ ] **Step 4:** `node scripts/migrate.mjs` no `_test` e rodar os três testes → PASS.
- [ ] **Step 5:** `git commit -m "feat(sinal): colunas do link agendado e regras de reserva"`

### Task 2: Pagamento total (100%)

**Files:**
- Modify: `src/features/appointments/core.ts:154-156` (validação do pedido), `core.ts` `editDetails` (pedido acompanha o total quando era total), `afterPaymentChange` (quitado)
- Modify: `src/features/payments/charges.ts` `applyProviderPayment` (ramo `deposit`)
- Modify: `src/features/appointments/PaymentFields.tsx` (atalhos 30% · 50% · Total no "Pedir ao cliente")
- Modify: `src/features/appointments/payment.ts` `paymentLabel` (`deposit_requested` + total → "Pagamento pedido R$ X")
- Modify textos: `src/features/reminders/text.ts` (`depositLines`, `DEFAULT_BOOKING_DEPOSIT` uso, `depositDueText`, `depositReceivedText`), `src/features/payments/unpaid-warning.ts` (`unpaidWarningText` + título do push), `src/features/payments/notify.ts` (push "pagou o sinal"), `src/features/payments/ui/PayClient.tsx` e `pay-page.ts` (rótulo "Sinal"→"Pagamento")
- Test: `tests/unit/payment.test.ts`, `tests/unit/booking-text.test.ts`, `tests/db/payment.test.ts`, `tests/db/payments-flow.test.ts`, `tests/db/edit-details.test.ts`

**Interfaces:**
- Consumes: `isFullRequest`, `depositWord` (Task 1).
- Produces: `depositLines(cents, pixKey?, copyPaste?, payUrl?, full = false)`; `MessageData.deposit.full?: boolean`; `paymentLabel` aceita `money.full?: boolean`.

- [ ] **Step 1: Testes que falham**
  - db `payment.test.ts` "aceita pedido igual ao total": `insertAppointment` com `depositRequestCents === owed` → ok, `deposit_requested_cents` = owed; pedido > owed → `VALIDATION`/`depositAmount`.
  - db `payments-flow.test.ts` "pagamento total pelo link quita": cobrança do pedido total aprovada → `status = confirmed`, `paid_at` preenchido, `payment_method` = o do MP; `paymentState` → `advance`.
  - db `payment.test.ts` "Sinal recebido com o total quita": `setPayment` no valor total de um pedido total → `paid_at` preenchido e confirmado.
  - db `edit-details.test.ts` "pedido total acompanha o novo total": pedido 12000 de 12000, subir adicional +2000 → pedido 14000; pedido 3000 de 12000, subir → pedido continua 3000.
  - unit `booking-text.test.ts`: `depositLines(12000, "chave", false, null, true)` começa com "Para confirmar, falta só o pagamento de R$ 120,00."; com `payUrl` idem. `depositReceivedText` com full → "Recebi seu pagamento de R$ 120,00".
  - unit `payment.test.ts`: `paymentLabel("deposit_requested", null, { paidCents: 0, remainingCents: 12000, requestedCents: 12000, full: true })` === "Pagamento pedido R$ 120,00".
- [ ] **Step 2:** rodar esses arquivos → FAIL.
- [ ] **Step 3:** Implementar:
  - `core.ts`: trocar `requested >= owed` por `requested > owed`.
  - `afterPaymentChange`: quando coberto e pago ≥ `price_cents` e sem `paid_at`, gravar `paid_at = now` e `payment_method` (o do último pagamento do extrato, `null` se não houver) junto da confirmação. Isso cobre MP e "Sinal recebido".
  - `editDetails`: se antes `isFullRequest(requested, oldOwed)`, gravar `deposit_requested_cents` = novo owed (a regra atual "pedido ≥ total novo é limpo" continua para os demais).
  - `PaymentFields`: no modo "Pedir ao cliente", linha de 3 botões (`aria-pressed`) 30% · 50% · Total com o valor embaixo (`suggestedDeposit` com 30/50, Total = `totalCents`); tocar preenche o campo (continua editável). Texto de ajuda com Total: "Pagamento total: pago, o horário fica confirmado e quitado". Erro: "Digite um valor até o total (ex.: 30,00)."
  - Textos: passar `full` por `composeBooking` (`booking-send.ts`), `sendDepositDue`, `unpaidWarningText`, `notify.ts`, página `/p/` (calculado com `isFullRequest(requested, price)`).
- [ ] **Step 4:** rodar os arquivos → PASS; `npx tsc --noEmit` limpo.
- [ ] **Step 5:** `git commit -m "feat(sinal): pedir pagamento total (100%)"`

### Task 3: "Reservado" na tela

**Files:**
- Modify: `src/features/appointments/AppointmentCard.tsx` (status `pending_confirmation` + reserva → selo "Reservado · aguardando pagamento", cor `wait`, ícone ampulheta)
- Modify: `src/features/appointments/AgendaDay.tsx:113` e o card da grade (rótulo "reservado", fundo `--wait-bg` + barra `#e0a21a`, como na prancha)
- Modify: `src/features/appointments/DepositAgenda.tsx:36` (rótulo "Reservado" quando é reserva)
- Modify: `src/features/appointments/version.ts` só se o card passar a ler campo que não está lá
- Test: `tests/unit/appointment-status-label.test.ts` (novo) para a função pura de rótulo

**Interfaces:**
- Consumes: `isReserved` (Task 1). `listDay`/`pendencias` já trazem `depositRequestedCents` e `paidCents`; se algum não trouxer, acrescentar.
- Produces: `statusLabel(a, now): { text: string; tone: "wait" | "ok" | "muted" | "fail" }` em `src/features/appointments/status-label.ts`, usado pelos três componentes.

- [ ] **Step 1:** teste: reserva → `{ text: "Reservado · aguardando pagamento", tone: "wait" }`; pending sem pedido → "Aguardando confirmação"; confirmado → "Confirmado".
- [ ] **Step 2:** FAIL. **Step 3:** criar `status-label.ts` e usar nos três lugares (texto curto "Reservado" na grade e listas, longo no cartão). **Step 4:** PASS + `tsc`.
- [ ] **Step 5:** `git commit -m "feat(agenda): horário com pagamento pendente aparece como Reservado"`

### Task 4: Reservas no passo "Quando?" e dados do aviso

**Files:**
- Modify: `src/features/appointments/actions.ts` `bookingSlots` (linha ~72)
- Create: `src/features/appointments/reserved-slots.ts` (puro)
- Modify: `src/features/appointments/actions.ts` (nova `reservedInfo`)
- Test: `tests/unit/reserved-slots.test.ts`, `tests/db/reserved-slots.test.ts`

**Interfaces:**
- Consumes: `isReserved`, `freeSlots` (`src/features/hours/slots.ts`), `listDay`.
- Produces:
  - `reservedSlots(args: { date; day; durationMin; busy: Busy[]; reserved: (Busy & { id: string })[]; stepMin; notBefore? }): { time: string; appointmentId: string }[]` = horários livres quando se ignora **uma** reserva e não livres com tudo; se o horário esbarra em 2 reservas ou numa reserva + outro ocupado, não entra.
  - `bookingSlots` devolve `{ slots: string[]; reserved: { time: string; appointmentId: string }[]; closed: boolean }`.
  - `reservedInfo(id: string): Promise<ActionResult<ReservedInfo>>` com `type ReservedInfo = { id: string; client: string /* primeiro nome */; service: string; startsAt: string; endsAt: string; leftCents: number; full: boolean; linkExpiresAt: string | null; linkAt: string | null }`; `NOT_FOUND` se não é mais reserva.
- [ ] **Step 1:** unit: dia 08–18, serviço 60 min, reserva 10:00–11:00 e confirmado 13:00–14:00 → `reserved` contém `10:00` (e 09:15–10:45 que só batem na reserva), não contém 12:15; duas reservas 10:00 e 10:30 → 10:15 fora. db: `bookingSlots` com uma reserva no dia devolve o horário em `reserved` e não em `slots`; pago a reserva → some de `reserved`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar (em `bookingSlots`, separar `appts` em reservas e demais com `isReserved`). **Step 4:** PASS.
- [ ] **Step 5:** `git commit -m "feat(agendar): horários reservados no passo Quando?"`

### Task 5: Trocar a reserva no servidor

**Files:**
- Modify: `src/lib/errors.ts` (códigos e tipo)
- Modify: `src/features/appointments/core.ts` (`insertAppointment`, `moveAppointment`, `editAppointment`, `editDetails` + helper novo)
- Modify: `src/features/appointments/actions.ts` (`createAppointment`, `rescheduleAppointment`, `editAppointmentAction`, `editAppointmentDetailsAction`)
- Test: `tests/db/reserved-replace.test.ts` (novo)

**Interfaces:**
- Produces:
  - `ERROR_MESSAGES.SLOT_RESERVED = "Esse horário está reservado para outro cliente, aguardando pagamento."`, `RESERVATION_PAID = "O cliente acabou de pagar. O horário continua com ele."`
  - `ActionResult` falha ganha `reservedId?: string`; helper `failReserved(id: string, field = "time")`.
  - Em `core.ts`: `findReservedConflict(tx, startsAt: Date, blockedUntil: Date, ignoreId?: string, now?: Date): Promise<string | null>` (id da única reserva no caminho, null se não há conflito ou se há outro ocupado) e `takeReservedSlot(tx, reservedId: string, opts: { notifyClient: boolean; createdBy: string | null; now: Date }): Promise<ActionResult<{ wallet: Outcome | null }>>` (confere com `for update` que ainda é reserva → senão `RESERVATION_PAID`; chama `setStatus(tx, id, "cancelled", now, createdBy, notifyClient)`).
  - Entrada nova opcional `replace?: { reservedId: string; notifyClient: boolean }` em `insertAppointment`, `moveAppointment`, `editAppointment`, `editDetails`. Form: `replaceReservedId`, `replaceNotify` ("1"/"0"). `rescheduleAppointment(id, date, time, durationMin, notifyClient, replace?)`.
- Regras: sem `replace` e o único conflito é reserva → `failReserved(id)`; com `replace` e o conflito é exatamente aquela reserva → `takeReservedSlot` e segue; tudo dentro da mesma transação (`withTenant`), depois de `lockTenant`. Conflito com outro ocupado → `SLOT_TAKEN` como hoje.
- [ ] **Step 1: Testes db** (`reserved-replace.test.ts`):
  - "agendar por cima de reserva sem replace devolve SLOT_RESERVED com o id"
  - "com replace cancela a reserva e agenda" (reserva `cancelled`, `cancel_notice_at` preenchido quando `notifyClient`, novo atendimento criado)
  - "pagou antes de trocar: RESERVATION_PAID e nada muda"
  - "insert falha depois do cancelamento (ex.: bloqueio no horário) → reserva continua"
  - "reserva + confirmado no caminho → SLOT_TAKEN, sem reservedId"
  - "sinal pago parcialmente da reserva vira crédito do cliente dela" (`client_ledger` `credit_in`)
  - "remarcar por cima (moveAppointment) com replace funciona igual"
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS + `tests/db/reschedule.test.ts` e `edit-details.test.ts` continuam verdes.
- [ ] **Step 5:** `git commit -m "feat(agenda): cancelar reserva e usar o horário na mesma transação"`

### Task 6: Aviso "Horário reservado" nas telas

**Files:**
- Create: `src/features/appointments/ReservedAsk.tsx`
- Modify: `src/features/appointments/BookingSteps.tsx` (chip âmbar no Quando?; "Outro horário" e erro do servidor `SLOT_RESERVED`), `NewAppointmentSheet.tsx` (hidden `replaceReservedId`/`replaceNotify`; trata `RESERVATION_PAID` com toast e volta ao Quando?)
- Modify: `EditAppointmentSheet.tsx`, `EditDetailsSheet.tsx`, `AgendaDay.tsx` (arraste/setas), `RescheduleOptions.tsx`: ao receber `SLOT_RESERVED`, abrir `ReservedAsk` e repetir com `replace`
- Test: `tests/e2e/reserva.spec.ts` (novo; iphone-15 e desktop)

**Interfaces:**
- Consumes: `reservedInfo`, `bookingSlots().reserved`, `failReserved` (Tasks 4–5), `NotifyAsk` existente.
- Produces: `<ReservedAsk reservedId open onKeep() onReplace(notify: boolean) />`: passo 1 "Horário reservado para {nome}" (fatos: dia · faixa · serviço; "Sinal/Pagamento R$ X · link vence {hoje às 18:00}" ou "link sai {qua, 9/12 às 9:00}"); botões **Manter a reserva** (principal) e **Cancelar reserva e agendar** (contorno vermelho); passo 2 = `NotifyAsk` "Avisar {nome} no WhatsApp?" com "Cancelar e avisar" / "Cancelar sem avisar" / Voltar (só pergunta quando o cliente tem WhatsApp; senão segue sem avisar). Celular: diálogo de baixo; desktop: diálogo central. Carregando com esqueleto; erro com "Tentar de novo".
- [ ] **Step 1: e2e** `reserva.spec.ts`: (a) cria reserva com "Pedir ao cliente"; novo agendar no mesmo dia mostra chip "Reservado"; tocar → "Manter a reserva" volta ao Quando?; (b) tocar → Cancelar reserva e agendar → Cancelar sem avisar → Agendar → Órbita ok; a antiga aparece cancelada; (c) arraste de outro atendimento para cima da reserva abre o aviso.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npx playwright test tests/e2e/reserva.spec.ts --trace off` PASS nos dois projetos.
- [ ] **Step 5:** `git commit -m "feat(agendar): aviso de horário reservado com manter ou cancelar"`

### Task 7: Escolher quando o link sai (agendar)

**Files:**
- Modify: `src/features/appointments/PaymentFields.tsx` ("Quando mandar o link?" Agora | Escolher dia; faixa de dias até a véspera + chips `LINK_HOURS`; só com "Pedir ao cliente" e com `bookingExtras().message.sends` e cliente com telefone)
- Modify: `BookingSteps.tsx` (Tudo certo?: pílula "link qua 9/12 · 9h" na linha do pagamento; prévia do WhatsApp com o texto da reserva)
- Modify: `actions.ts` `createAppointment` (campos `depositLinkDate`/`depositLinkTime` → `parseLinkSchedule`; inválido = `VALIDATION`/`depositLinkDate`), `core.ts` `insertAppointment` (`depositLinkAt` gravado só se há pedido)
- Modify: `src/features/messaging/booking-send.ts` (`composeBooking`/`deliverBooking`: com `depositLinkAt` futuro não abre cobrança nem manda Pix; usa `depositLaterLines`; com mensagem de agendamento desligada na Central, nada sai)
- Modify: `src/features/reminders/text.ts` (nova `depositLaterLines`)
- Test: `tests/unit/booking-text.test.ts`, `tests/db/deposit-link.test.ts` (novo)

**Interfaces:**
- Consumes: `parseLinkSchedule`, `LINK_HOURS`, `depositWord`.
- Produces: `depositLaterLines(cents: number, linkAt: Date, now: Date, full: boolean): string` →
  "O link para o {sinal|pagamento} de R$ X chega {qua, 9/12}.\nCom ele pago, seu horário fica confirmado." (dia com `dayLabel`/`slotLabel` existentes); `MessageData.deposit.laterAt?: Date`.
- [ ] **Step 1:** unit: texto exato acima para 3000/9 dez/full false e 12000/full true. db `deposit-link.test.ts`: "agendar com link agendado grava deposit_link_at e não abre cobrança" (nenhuma linha em `payments_online`, mensagem enviada contém "chega na qua, 9/12" e não contém "Pix:" nem "/p/"); "data no dia do horário → VALIDATION"; "sem pedido, campos ignorados".
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** `git commit -m "feat(sinal): escolher o dia e a hora em que o link sai"`

### Task 8: Worker manda o link agendado e segura os avisos

**Files:**
- Create: `src/features/payments/scheduled-link.ts`
- Modify: `src/features/reminders/run.ts` (chamar antes de `sendDueBookingRetries`)
- Modify: `src/features/reminders/core.ts` `claimDue` e `src/features/reminders/nudge.ts` `claimNudges` (filtro `deposit_link_at is null`; e "Sinal pendente" não sai se `deposit_link_sent_at > now - 12h`, no mesmo ponto de `recentUnpaidWarning`)
- Test: `tests/db/deposit-link.test.ts` (acrescentar), `tests/db/deposit-due.test.ts`, `tests/db/nudge.test.ts`

**Interfaces:**
- Consumes: `openCharge`, `payLinkUrl`, `pixCopyPaste`, `sendDirect`/`messagingForInstance`, `recordMessage`, `nextSendable`, `isReserved`, `depositWord`, `sendToAll` (push).
- Produces: `sendDueDepositLinks(tenantId: string, now?: Date): Promise<{ sent: number; failed: number; skipped: number }>`; texto `depositLinkText(a: { service; startsAt; cents; full }, how: { payUrl } | { pixKey; copyPaste }, now): string` = "Oi! Segue o link para o {sinal|pagamento} de R$ X do seu horário de {serviço} {dia} às {hora}. Com ele pago, seu horário fica confirmado.\n{link}" (Pix: "Pix: {chave}" + "Pode me mandar o comprovante por aqui 😊", copia e cola numa 2ª mensagem como no `booking-send`).
- Regras: UPDATE atômico `set deposit_link_at = null where deposit_link_at <= now returning id`; para cada: só envia se `isReserved`, telefone, sem SAIR, WhatsApp do estabelecimento; grava `deposit_link_sent_at = now`; mensagem `kind = auto_reply`. Falha temporária (`WHATSAPP_UNAVAILABLE`): `deposit_link_at = nextSendable(now + 5 min)` enquanto faltar ≥ 6 h para o horário; recusada/desconectado: push ao responsável "Não consegui mandar o link de {nome}" (tag `link-agendado`) e para.
- [ ] **Step 1: Testes db:** "manda na hora certa e uma vez só" (duas chamadas seguidas → 1 envio); "não manda se pagou/cancelou/remarcou para antes"; "falha temporária volta em 5 min"; "1º aviso não sai enquanto o link está agendado" (`claimDue` vazio); "Sinal pendente não sai nas 12 h depois do link" e sai depois; "MP: abre cobrança com prazo de 24 h a partir do envio".
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS + `tests/db/deposit-due.test.ts`, `nudge.test.ts`, `payments-unpaid-warning.test.ts` verdes.
- [ ] **Step 5:** `git commit -m "feat(sinal): worker manda o link no dia marcado"`

### Task 9: Cartão do horário: envio agendado, Mandar agora, Mudar dia

**Files:**
- Create: `src/features/payments/ui/ScheduledLinkRow.tsx`
- Modify: `src/features/payments/ui/OnlineDepositStatus.tsx` e o lugar equivalente do modo Pix no `AppointmentCard.tsx` (linha do tempo: "Link sai qua, 9/12 às 9:00" em âmbar + botões **Mandar agora** / **Mudar dia**)
- Modify: `src/features/payments/charge-actions.ts` (ações novas; `resendDepositLinkAction` limpa o agendamento)
- Modify: `src/features/messaging/appointment-messages.ts` ("Cobrar sinal" limpa o agendamento)
- Modify: `src/features/appointments/core.ts` `moveAppointment`/`editAppointment`/`editDetails` (horário novo em que `linkScheduleStillValid` é falso → limpa `deposit_link_at` e devolve `linkCleared: true`); telas mostram toast "O link agendado foi cancelado. Mande pelo cartão quando quiser."
- Test: `tests/db/deposit-link.test.ts` (acrescentar), `tests/e2e/reserva.spec.ts` (acrescentar)

**Interfaces:**
- Consumes: `sendDueDepositLinks` internals (extrair `sendDepositLinkNow(tenantId, appointmentId, now)` em `scheduled-link.ts` e usar nos dois).
- Produces: `sendDepositLinkNowAction(id: string): Promise<ActionResult>`; `setDepositLinkAtAction(id: string, date: string, time: string): Promise<ActionResult<{ linkAt: string }>>` (mesma validação de `parseLinkSchedule`; `VALIDATION` com campo).
- [ ] **Step 1:** db: "Mandar agora manda e limpa o agendado"; "Mudar dia grava a nova data; véspera inválida recusa"; "Cobrar sinal limpa o agendado"; "remarcar para antes da data do link limpa e devolve linkCleared". e2e: agendar com "Escolher dia" → cartão mostra "Link sai …" → Mudar dia → nova data aparece.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS.
- [ ] **Step 5:** `git commit -m "feat(sinal): link agendado no cartão com mandar agora e mudar dia"`

### Task 10: Fechamento

**Files:** `docs/modulos/agenda.md`, `docs/modulos/carteira.md`, `docs/modulos/lembretes.md`, `docs/superpowers/specs/…-design.md` e este plano copiados para o repo; prints em `/mnt/project-files/reserva-sinal/prints/` (iphone-15 e desktop 1440: Quando? com reserva, aviso, Sinal com Total + link agendado, Tudo certo?, cartão).

- [ ] **Step 1:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (unit + db no `_test`), e2e afetados: `reserva`, `agendamento`, `agenda-dia`, `pagamento`, `agendamentos`, `eventos-externos`. Tudo verde.
- [ ] **Step 2:** atualizar as fichas dos módulos (seções "Reserva aguardando pagamento (04/12)", "Pagamento total (04/12)", "Link agendado (04/12)", migration 0093, rodada nova do worker).
- [ ] **Step 3:** `git commit -m "docs: reserva, pagamento total e link agendado"` e push; PR rascunho para `main`.
