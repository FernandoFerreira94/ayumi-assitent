# Horário fixo nos planos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Sem segundo revisor** (pedido do usuário): quem executa roda `pnpm typecheck`, `pnpm lint` e os testes de cada task e no fim a suíte inteira.

**Goal:** Ao vender um pacote, o dono escolhe Agendar depois | Agendar todas agora | Horário fixo; o horário fixo é mantido por um robô diário (janela de 28 dias).

**Architecture:** Regra `fixed_slots` (uma por pacote/cliente) + `appointments.fixed_slot_id`. Funções puras em `features/fixed-slots/rules.ts`; banco em `core.ts` reaproveitando `insertAppointment` (que já faz lock, pacote, conflito e bloqueio); robô no worker no molde de `runRecurringExpenses`; UI em folhas dentro do fluxo de venda existente.

**Tech Stack:** Next.js 16 (server actions), Drizzle + Postgres (RLS por `app.tenant_id`), pg-boss (worker), vitest, vaul/AdaptiveSheet, Sonner.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-13-horario-fixo-design.md` (ler antes). Prancha: `/mnt/project-files/horario-fixo/prancha-horario-fixo.html` (no PC: `Projetos\bubbly\prancha-horario-fixo.html`).

## Global Constraints
- Migration `src/db/migrations/0136_fixed_slots.sql` (confirmar com `ls src/db/migrations | sort | tail -3` que 0136 continua livre; se não, usar a próxima e ajustar o nome).
- Nunca `.env.local` (é produção). Testes de banco: `DATABASE_URL` de Postgres local `_test` (`docker run -d --name bubbly-fixo-pg -e POSTGRES_DB=assist_test -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55436:5432 postgres:16` + `node scripts/migrate.mjs`).
- Trava de migrations: se o hook bloquear a criação da migration, PARAR e pedir ao usuário `New-Item .claude\liberar-migrations` na pasta do worktree. Nunca burlar.
- UI: só folhas/diálogos (AdaptiveSheet/Drawer já usados em `PackageSheets.tsx`), campos ≥16px, toast Sonner no topo, Órbita só no confirmar. Textos neutros pt-BR: "o cliente", "estabelecimento".
- Textos exatos (da prancha): título do passo "Como ficam as sessões?"; opções "Agendar depois" / "Agendar todas agora" / "Horário fixo"; botões "Fixar toda {dia}, {HH:MM}", "Marcar as {N}"; selo "↻ fixo"; ações "Mudar o horário fixo", "Encerrar horário fixo"; pergunta "Cancelar também os já marcados ({N})?".
- Repete: só 1, 2 ou 4 semanas. Janela do robô: 28 dias. Prévia: 3 próximas.
- Rodar `graphify update .` antes do commit final e atualizar `docs/modulos/carteira.md` + `docs/modulos/agenda.md` (seção "Horário fixo").

## Review Focus
1. Robô rodando duas vezes no mesmo dia (ou duas instâncias do worker) não pode duplicar horário nem mandar push duas vezes → UNIQUE (`fixed_slot_id`, `starts_at`) e UNIQUE de `fixed_slot_misses` + `ON CONFLICT DO NOTHING`. Teste em Task 3.
2. Dia cancelado só aquele não pode voltar na próxima rodada → o UNIQUE vale para qualquer status. Teste em Task 3.
3. Pacote sem sessões (ou vencido) não pode bloquear o robô: marca "a pagar" e manda o push "acabou" uma única vez (`fixed_slots.renew_notified_at`). Teste em Task 3.
4. Horário de verão/fuso: datas sempre em YYYY-MM-DD do fuso do estúdio e `toInstant(date, time)` de `@/lib/dates`; nunca somar 7×24h em `Date`. Teste em Task 2 (virada de ano 26/12 → 02/01).
5. Estúdio só leitura/fechado (`readOnlySince`, `closedAt`) é pulado pelo robô; erro num estúdio não para os outros. Teste em Task 4.

---

### Task 1: Migration e schema

**Files:**
- Create: `src/db/migrations/0136_fixed_slots.sql`
- Modify: `src/db/schema.ts` (tabelas `fixedSlots`, `fixedSlotMisses`; coluna `appointments.fixedSlotId`)
- Test: `tests/db/fixed-slots-schema.test.ts`

**Interfaces — Produces:**
- `fixed_slots(id uuid pk, tenant_id, client_id, client_package_id uuid null, service_ids uuid[] not null (1..5), weekday smallint 0-6, time text 'HH:MM', every_weeks smallint in (1,2,4), starts_on date, renew_notified_at timestamptz null, ended_at timestamptz null, created_by text null, created_at)`; FKs compostas com `tenant_id` como em 0051 (clients, client_packages); índice `(tenant_id) where ended_at is null`; UNIQUE parcial `(client_package_id) where ended_at is null` (um ativo por pacote).
- `appointments.fixed_slot_id uuid null` com FK composta `(tenant_id, fixed_slot_id)`; UNIQUE `(fixed_slot_id, starts_at)` (sem filtro de status).
- `fixed_slot_misses(id, tenant_id, fixed_slot_id, on_date date, reason text check in ('busy','blocked','closed'), resolved_at timestamptz null, UNIQUE (fixed_slot_id, on_date))`.
- GRANT: `fixed_slots` SELECT/INSERT/UPDATE; `fixed_slot_misses` SELECT/INSERT/UPDATE. RLS + FORCE + policy `tenant_isolation` igual a `0126_waitlist_offers.sql`.

- [ ] Step 1: teste `fixed-slots-schema.test.ts` (Postgres real, molde `tests/db/package-balance-schema.test.ts`): (a) inserir 2 appointments com mesmo `fixed_slot_id`+`starts_at` → erro 23505; (b) `every_weeks = 3` → 23514; (c) outro tenant não vê `fixed_slots` (RLS); (d) 2 slots ativos no mesmo pacote → 23505, mas um com `ended_at` preenchido passa.
- [ ] Step 2: rodar → FAIL (tabela não existe).
- [ ] Step 3: escrever migration (cabeçalho comentado explicando cada tabela, estilo das migrations vizinhas) e schema Drizzle.
- [ ] Step 4: `node scripts/migrate.mjs` no banco de teste + rodar teste → PASS.
- [ ] Step 5: commit `feat(horario-fixo): tabelas fixed_slots e fixed_slot_misses (0136)`.

### Task 2: Regras puras

**Files:**
- Create: `src/features/fixed-slots/rules.ts`
- Test: `tests/unit/fixed-slots-rules.test.ts`

**Interfaces — Produces:**
- `type FixedRule = { weekday: number; time: string; everyWeeks: 1 | 2 | 4; startsOn: string }`
- `nextDates(rule: FixedRule, from: string, until: string): string[]` — datas YYYY-MM-DD ≥ max(from, startsOn) e ≤ until, no `weekday`, com passo de `everyWeeks` semanas contado a partir da primeira ocorrência ≥ `startsOn` (somar dias em data de calendário, sem `Date` local).
- `firstDates(rule, from, count): string[]` — as `count` primeiras (para prévia e "Agendar todas").
- `type DateCheck = "free" | "busy" | "blocked" | "closed" | "holiday"`
- `checkDate(a: { date: string; time: string; durationMin: number; day: Day; busy: Busy[]; blocks: Busy[]; holidays: string[] }): DateCheck` — ordem: `closed` (dia null, fora de abre/fecha, ou cruza a pausa via `dayBreak`) → `blocked` → `busy` → `holiday` → `free`. `Day`/`Busy`/`dayBreak` de `@/features/hours/slots`.
- `fixedLabel(rule): string` → "toda sexta, 18:00" | "a cada 2 semanas, sexta, 18:00" | "a cada 4 semanas, sexta, 18:00".
- `fixedScheduleText(a: { clientFirstName: string; label: string; service: string; dates: string[] }): string` → texto da prancha: "Oi, {nome}! Seu horário fixo ficou {label} ({serviço}).\nPróximas: 19/12, 26/12, 02/01 e 09/01.\nEu te lembro um dia antes de cada uma." (para "Agendar todas", `label` = null e a 1ª linha vira "Oi, {nome}! Suas sessões de {serviço} ficaram marcadas:").
- `WINDOW_DAYS = 28`, `PREVIEW_COUNT = 3`.

- [ ] Step 1: testes: `nextDates({weekday:5,time:"18:00",everyWeeks:1,startsOn:"2026-12-13"},"2026-12-13","2027-01-10")` = `["2026-12-18","2026-12-25","2027-01-01","2027-01-08"]`; everyWeeks 2 a partir de 2026-12-18 até 2027-01-31 = `["2026-12-18","2027-01-01","2027-01-15","2027-01-29"]`; `from` depois de startsOn mantém a fase (everyWeeks 2, from "2026-12-26" → primeira "2027-01-01"); `checkDate` devolve cada um dos 5 casos (dia null → closed; 18:00 com fecha 18:30 e 60 min → closed; pausa 12-13 e horário 12:30 → closed; bloco sobreposto → blocked; busy sobreposto → busy; feriado → holiday); `fixedLabel` dos 3 ritmos; `fixedScheduleText` com 4 datas junta com vírgulas e " e ".
- [ ] Step 2: rodar `pnpm vitest run tests/unit/fixed-slots-rules.test.ts` → FAIL.
- [ ] Step 3: implementar.
- [ ] Step 4: → PASS.
- [ ] Step 5: commit `feat(horario-fixo): regras puras de datas e conflito`.

### Task 3: Núcleo no banco

**Files:**
- Create: `src/features/fixed-slots/core.ts`
- Modify: `src/features/appointments/core.ts` (`BookingInput.fixedSlotId?: string` gravado em `appointments.fixed_slot_id`; nada mais muda)
- Test: `tests/db/fixed-slots.test.ts`

**Interfaces:**
- Consumes: Task 1 tabelas; Task 2 `nextDates`, `firstDates`, `checkDate`, `WINDOW_DAYS`; `insertAppointment`, `getHours`, `holidaysBetween` (uf/cidade do tenant), `lockTenant`, `pickSession`, `reserveSession`, `totalWithSession` (`@/features/wallet/session-use`, o mesmo usado em `insertAppointmentIn`).
- Produces:
  - `previewDates(tx, input: { clientId; serviceIds: string[]; dates: { date: string; time: string }[] }): Promise<{ date; time; check: DateCheck; suggestions: string[] }[]>` — `suggestions` só quando `check` ≠ free/holiday: até 3 horários livres do mesmo dia (`freeSlots`, mais perto do pedido) e, se nenhum, o mesmo horário no dia seguinte livre (formato "YYYY-MM-DD HH:MM" para outro dia, "HH:MM" para o mesmo dia).
  - `bookAll(tx, tenantId, input: { clientId; clientPackageId: string; serviceIds; items: { date; time }[]; createdBy }): Promise<ActionResult<{ ids: string[] }>>` — tudo num savepoint; cada item `insertAppointment({... packageId: clientPackageId, usePackage: true})`; qualquer falha ⇒ desfaz tudo e devolve `fail(code, "items.<i>")`.
  - `createFixedSlot(tx, tenantId, input: { clientId; clientPackageId: string; serviceIds; rule: FixedRule; createdBy }): Promise<ActionResult<{ id: string; created: string[]; missed: { date; reason }[] }>>` — insere a regra e chama `fillWindow`.
  - `fillWindow(tx, tenantId, slotId, today: string): Promise<{ created: string[]; missed: { date: string; reason: "busy" | "blocked" | "closed" }[]; packageEnded: boolean }>` — para cada data de `nextDates(rule, today, today+28)` sem appointment da série naquela `starts_at` e sem miss: checa (`checkDate`); `free`/`holiday` ⇒ `insertAppointment` com `fixedSlotId`, `usePackage: true`, `packageId: slot.clientPackageId` só se o pacote ainda tem sessão usável (senão `usePackage: false` = a pagar), sem sinal; SLOT_TAKEN no insert também vira miss `busy`. Conflito ⇒ `insert into fixed_slot_misses ... on conflict do nothing returning id` (só os retornados entram em `missed`). `packageEnded` = pacote sem sessão usável e `renew_notified_at` nulo (marca `renew_notified_at = now()` na mesma transação).
  - `endFixedSlot(tx, id, cancelFuture: boolean): Promise<ActionResult<{ cancelled: number }>>` — `ended_at = now()`; com `cancelFuture`, `setStatus(..., "cancelled")` em cada horário futuro da série ainda não concluído (sem aviso ao cliente).
  - `updateFixedSlot(tx, tenantId, id, rule: FixedRule, today): Promise<ActionResult<{ created; missed }>>` — encerra a regra antiga cancelando futuros da série e cria uma nova com o mesmo pacote (histórico fica no slot antigo).
  - `relinkOnRenew(tx, tenantId, clientId, clientPackageId): Promise<number>` — para o slot ativo do cliente cujo pacote não tem sessão usável e cujos serviços o pacote novo cobre: troca `client_package_id`, zera `renew_notified_at`; para cada horário futuro da série com `client_package_id` nulo, sem promoção/presente/desconto e sem nenhuma linha em `client_ledger`: aplica `pickSession(..., packageId)` + `totalWithSession` (atualiza `price_cents`, `client_package_id`, `paid_at` se cobriu) + `reserveSession`, sob `lockTenant`. Devolve quantos ganharam sessão.
  - `missedFor(tx, slotId)` / `resolveMiss(tx, missId, action: "skip" | { date; time })` — escolher outro = `insertAppointment` com `fixedSlotId` no novo dia/hora e `resolved_at`.
- [ ] Step 1: testes (molde `tests/db/booking-package-sale.test.ts`): pacote de 4 sessões, sexta 18:00 toda semana; `createFixedSlot` hoje 2026-12-13 cria 4 horários com sessão e `fixed_slot_id`; rodar `fillWindow` de novo no mesmo dia cria 0 e `missed` vazio (Review 1); cancelar o de 25/12 e rodar de novo não recria (Review 2); bloco em 01/01 ⇒ `missed=[{date:"2027-01-01",reason:"blocked"}]` só na 1ª rodada; pacote esgotado ⇒ próximos "a pagar" (`client_package_id` nulo, `price_cents` cheio) e `packageEnded` true só uma vez (Review 3); `bookAll` com 2º item em horário ocupado ⇒ nenhum horário criado e erro `items.1`; `endFixedSlot(cancelFuture)` cancela só os futuros e devolve o número; `relinkOnRenew` dá sessão do pacote novo a horário "a pagar" sem pagamento e não toca no que já tem pagamento.
- [ ] Step 2: rodar com `DATABASE_URL` de teste → FAIL.
- [ ] Step 3: implementar.
- [ ] Step 4: → PASS; rodar também `tests/db/booking-package-sale.test.ts` e `tests/db/package-balance.test.ts` (não podem quebrar).
- [ ] Step 5: commit `feat(horario-fixo): criar, agendar todas, janela do robô, encerrar e renovar`.

### Task 4: Robô diário e avisos

**Files:**
- Create: `src/features/fixed-slots/run.ts`
- Modify: `src/worker/index.ts` (fila `fixed-slots`, `boss.schedule(..., "20 3 * * *")` = 00:20 BRT, mesmo molde de `RECURRING_QUEUE`)
- Modify: `src/features/wallet/actions.ts` (`sellPackageAction`: depois do commit da venda, `relinkOnRenew` na mesma transação da venda)
- Test: `tests/db/fixed-slots-run.test.ts`

**Interfaces:**
- Produces: `runFixedSlots(now = new Date()): Promise<{ created: number; missed: number; failed: number }>` — todos os tenants com `readOnlySince` e `closedAt` nulos; por tenant, `withTenant` + `fillWindow` de cada slot ativo; push depois do commit com `sendToAll(tx, pushFromEnv(), …)`:
  - miss: título "Horário fixo de {Nome} bateu", corpo "{Sex 23/01} {18:00} está {bloqueada (folga) | ocupada | fora do expediente}. Não marquei esse dia.", url `/clientes?c={clientId}&fixo=1`, tag `fixo-miss`.
  - acabou: título "Pacote de {Nome} acabou", corpo "O horário fixo de {sexta 18:00} continua. As próximas entram como \"a pagar\", {R$ preço}.", url `/clientes?c={clientId}&renovar={templateId}`, tag `fixo-renovar`.
- [ ] Step 1: teste: 2 tenants, um com `read_only_since` ⇒ só o outro processado; erro forçado num tenant (slot com serviço excluído) conta em `failed` e não impede o outro (Review 5); push mockado chamado 1× por miss novo.
- [ ] Step 2: → FAIL. Step 3: implementar. Step 4: → PASS.
- [ ] Step 5: commit `feat(horario-fixo): robô diário e avisos ao dono`.

### Task 5: Ações do servidor

**Files:**
- Create: `src/features/fixed-slots/actions.ts` (`"use server"`, `requireWritableTenant`, `withTenant`, `revalidatePath("/agenda")` e `/clientes`)
- Test: `tests/db/fixed-slots-actions.test.ts`

**Interfaces — Produces:** `previewFixedAction(input)`, `bookAllAction(input)`, `createFixedSlotAction(input)`, `updateFixedSlotAction(input)`, `endFixedSlotAction({ id, cancelFuture })`, `resolveMissAction(input)`, `loadClientFixedSlot(clientId)` → `{ id; label; rule; serviceName; used; total; next: string | null; misses: {...}[] } | null`. Validação com o mesmo estilo de `parsePackageSale` (entrada `unknown`, `every_weeks` ∈ {1,2,4}, `time` HH:MM, `weekday` 0-6, até 5 serviços, até 30 itens no bookAll). Depois do commit de `createFixedSlotAction`/`bookAllAction`: uma mensagem WhatsApp com `fixedScheduleText` pelo mesmo envio de `sendClientMessage` (respeita SAIR/sem telefone/sem WhatsApp; falha não desfaz nada; devolve `message: "sent" | "skipped" | "failed"`).
- [ ] Step 1: teste: entrada inválida ⇒ `VALIDATION` com campo; criar envia 1 mensagem (mock de `messagingForInstance` como no molde) contendo "Próximas:"; cliente com SAIR ⇒ `message: "skipped"`.
- [ ] Step 2-4: FAIL → implementar → PASS.
- [ ] Step 5: commit `feat(horario-fixo): ações do servidor`.

### Task 6: UI da venda (telas 1-4 da prancha)

**Files:**
- Create: `src/features/fixed-slots/SessionsChoice.tsx` (passo "Como ficam as sessões?"), `FixedSlotForm.tsx` (dia, horário, repete, prévia), `BookAllList.tsx` (lista com Trocar e sugestões em chips)
- Modify: `src/features/wallet/PackageSheets.tsx` (`SellPackageSheet`: depois da venda concluída com sucesso, se o pacote tem ≥2 sessões, mostrar `SessionsChoice` no lugar do fechamento; "Agendar depois" fecha como hoje). No fluxo do agendar (venda dentro de `BookingSteps`) o passo **não** aparece (o horário já está sendo marcado lá).
- Test: `tests/unit/fixed-slots-ui.test.tsx` (Testing Library, molde `tests/unit/adaptive-sheet.test.tsx`)
- [ ] Step 1: teste: escolhendo "Horário fixo" e sexta 18:00 o botão diz "Fixar toda sexta, 18:00"; a prévia mostra 3 linhas; linha `busy` mostra "Trocar" e ao tocar mostra os chips de sugestão; "Agendar todas agora" com 4 sessões mostra "Marcar as 4".
- [ ] Step 2-4: FAIL → implementar (sucesso = Órbita do agendar já usada em `BookingOverlay`/`BookingSteps` + prévia da mensagem enviada; erro = toast com o texto do código) → PASS.
- [ ] Step 5: commit `feat(horario-fixo): escolha na venda do pacote`.

### Task 7: UI do dia a dia (telas 5-7)

**Files:**
- Modify: `src/features/appointments/AppointmentCard.tsx` (selo "↻ fixo" quando `fixedSlotId`; na folha de ações: "Mudar o horário fixo" abre `FixedSlotForm` em modo edição, "Encerrar horário fixo" abre confirmação com a pergunta e padrão marcado); `listDay` em `appointments/core.ts` passa `fixedSlotId` e o `fixedLabel`.
- Create: `src/features/fixed-slots/ClientFixedCard.tsx`; Modify: `src/features/clients/ClientRow.tsx` (card acima de `ClientPackages`; com pacote ativo e sem horário fixo, link discreto "Criar horário fixo"; `?fixo=1` abre os dias não marcados com Escolher outro/Pular; `?renovar=<templateId>` abre `SellPackageSheet` com o modelo).
- Test: `tests/unit/fixed-slots-card.test.tsx`
- [ ] Step 1: teste: card com `fixedSlotId` mostra "↻ fixo"; confirmação de encerrar mostra "Cancelar também os já marcados (3)?" marcada; `ClientFixedCard` mostra "Toda sexta, 18:00 · Corte", "2 de 4" e a próxima data.
- [ ] Step 2-4: FAIL → implementar → PASS.
- [ ] Step 5: commit `feat(horario-fixo): selo, ações no card e card na ficha`.

### Task 8: Fechamento

- [ ] `pnpm typecheck && pnpm lint && pnpm test` (com `DATABASE_URL` de teste) — tudo verde; colar o resumo no PR.
- [ ] Prints iPhone 15 e desktop das telas 1, 2, 3, 5 e 7 em `docs/superpowers/evidencias/horario-fixo/` (Playwright, deviceScaleFactor 2, banco de teste).
- [ ] Atualizar `docs/modulos/carteira.md` e `docs/modulos/agenda.md` (seção "Horário fixo": tabelas, robô 00:20, regras 1-7 do spec) e `docs/decisoes/README.md` (uma linha).
- [ ] `graphify update .`; commit `docs(horario-fixo): fichas e evidências`.
- [ ] Push e PR rascunho para `main`.
