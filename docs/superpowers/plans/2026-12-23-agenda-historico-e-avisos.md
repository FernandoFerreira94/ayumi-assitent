# Agenda automática, parte 1A: histórico do horário e avisos para a pessoa certa · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** todo horário guarda quem marcou, mudou, passou, confirmou, cancelou, aprovou ou recusou, e cada mudança avisa a profissional daquele horário em vez da equipe inteira.

**Architecture:** uma trigger em `appointments` grava cada mudança em `appointment_events`; o autor chega por `withTenant(..., author)`, na mesma transação. O cartão do horário lê essa tabela no "Histórico". O sino e o push de mudança feita pela equipe usam a mesma tabela e a mesma regra pura (`netChangeFor`), que olha o resultado final e ignora o que foi desfeito. Os avisos que já existem (link, lista de espera, oferta de remarcação) só ganham o destinatário certo.

**Tech Stack:** Next.js 16 (Server Actions), React 19, Drizzle/Postgres com RLS, pg-boss, vaul, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-agente-ia-salao-design.md`, seções 6, 7 e a linha 1A da seção 10. Da seção 1, só "aprovar ou recusar: a própria profissional, na agenda dela".

## Caminhos considerados para gravar o histórico

- **Trigger no banco (escolhido):** nenhum caminho escapa, inclusive os que ainda vão nascer (link do cliente, IA). Custo: regra em SQL, testada só com banco.
- **Chamada em cada função de `appointments/core.ts`:** tudo em TypeScript, mas há `update(appointments)` em 12 módulos além do core, e um esquecido vira buraco silencioso.
- **Comparar fotos da agenda no worker:** não mexe na gravação, mas não sabe quem fez.

## Global Constraints

- Execução e revisão em Sonnet, em worktree: `git worktree add ..\ayumi-historico-avisos -b claude/historico-avisos origin/main`. Copie para lá este plano e o desenho, que estão fora do git na pasta principal.
- `.env.local` é **produção**: testes só com `DATABASE_URL` de Postgres local terminado em `_test`.
- Migration em produção, merge e deploy só com OK direto do Fernando. PR nasce rascunho.
- Nenhuma dependência nova.
- `getDb()` e `membersOf()` nunca dentro de `withTenant` (esgota as conexões): a lista da equipe é lida antes.
- Quem fez a mudança não recebe aviso dela. Push de aviso falha sozinho: nunca desfaz nem trava a gravação do horário.
- Recepção não recebe estes avisos no celular; dona e gerente não recebem aviso novo de mudança feita pela equipe, salvo na própria agenda.
- Entre 21h e 6h o push de mudança feita pela equipe espera as 6h, menos quando o horário é antes das 9h dessa manhã. Link e lista de espera continuam tocando na hora, como hoje.
- Textos em pt-BR, neutros, sem travessão. Ícones só de `components/ui/Icon.tsx`; folha vaul com `repositionInputs={false}`; alvo de toque ≥ 44 px; cor só por token. Antes de mexer em tela, skills `webcode-*` e `docs/regras-ui.md`.
- Log sem nome, telefone ou texto de cliente.
- Commits terminam com a linha de coautoria do Claude em vigor na sessão.

## Review Focus

1. Arrastar e desfazer, ou cancelar e desfazer: o histórico mostra as duas ações, o celular não toca (Tasks 5 e 6).
2. Agendamento pelo link faz INSERT e UPDATE na mesma transação: uma linha só, "Marcado", sem um "Confirmado" colado (Task 1).
3. Horário fixo que cria 4 semanas, ou desativar uma profissional com 12 horários: um aviso com a contagem, não 12 (Task 6).
4. Mudança às 23h num horário das 8h da manhã seguinte toca na hora; num das 15h espera as 6h; desfeita de madrugada, não toca (Task 6).
5. A pessoa que fez a mudança saiu da equipe: o nome dela continua no histórico (Tasks 1 e 3).

## Files

| Arquivo | Papel |
|---|---|
| `src/db/migrations/0162_appointment_events.sql` (novo) | Tabela, trigger, `tenants.history_since` |
| `src/db/author.ts` (novo) | Quem está fazendo a mudança |
| `src/db/client.ts`, `src/db/schema.ts` | `withTenant` aceita o autor; tabela nova |
| `src/features/appointment-history/text.ts` (novo) | Frases do histórico (puro) |
| `src/features/appointment-history/changes.ts` (novo) | Resultado final de várias mudanças e texto do aviso (puro) |
| `src/features/appointment-history/store.ts`, `actions.ts` (novos) | Leituras e a action do cartão |
| `src/features/appointment-history/AppointmentHistorySheet.tsx` (novo) | Folha "Histórico" |
| `src/features/appointment-history/push-rules.ts`, `push-run.ts` (novos) | Quando tocar e a rodada do worker |
| `src/features/appointments/actions.ts`, `fixed-slots/actions.ts`, `team/actions.ts`, `public-booking/*`, `waitlist/*`, `reschedule-offers/*`, `messaging/inbound.ts`, `reminders/run.ts` | Passar autor e destinatário |
| `src/components/nav/NotificationBell.tsx`, `src/features/notifications/core.ts` | Linhas novas no sino |
| `src/worker/index.ts` | Rodada por minuto |

---

### Task 1: Tabela, trigger e autor da mudança

**Files:** Create `src/db/migrations/0162_appointment_events.sql`, `src/db/author.ts` · Modify `src/db/schema.ts`, `src/db/client.ts` · Test `tests/db/appointment-events.test.ts`

**Interfaces — Produces:**

```ts
// src/db/author.ts
export type ChangeAuthor =
  | { kind: "staff"; userId: string; name: string | null }
  | { kind: "client_link" | "client_whatsapp" | "ai" | "system" };
export const CLIENT_LINK: ChangeAuthor; export const CLIENT_WHATSAPP: ChangeAuthor; export const SYSTEM: ChangeAuthor;
export const staffAuthor = (me: { userId: string; userName: string | null }): ChangeAuthor;
// src/db/client.ts
export async function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, author?: ChangeAuthor): Promise<T>;
// src/db/schema.ts
export const appointmentEvents; // id (bigint, mode number), tenantId, appointmentId, kind, authorKind, authorUserId, authorName,
// fromStartsAt, toStartsAt, fromProfessionalId, toProfessionalId, fromStatus, toStatus, createdAt, notifiedAt
// tenants.historySince: Date
```

`kind`: `created | moved | professional_changed | confirmed | cancelled | reopened | approved | refused`.

- [ ] **Step 1: Testes que falham**, no molde de `tests/db/payment-push-team.test.ts` (salão, Ana e Bia, cliente, serviço). `ev(id)` devolve as linhas do horário em ordem de `id`, por `admin`; `set(id, patch, author?)` faz o `update` por `withTenant`.

```ts
const CARLA = { kind: "staff", userId: "u-carla", name: "Carla" } as const;
it("criar pelo core grava uma linha com autor", async () => {
  expect(await ev(id)).toMatchObject([{ kind: "created", author_kind: "staff", author_user_id: "u-carla", author_name: "Carla", from_starts_at: null, to_professional_id: ana }]);
});
it("sem autor informado = sistema");                       // author_kind "system", author_name null
it("mudar dia e profissional no mesmo update = uma linha moved com os dois lados"); // from/to de starts_at e de professional
it("só trocar a profissional = professional_changed");
it("INSERT e confirmação na mesma transação = só created");
it("confirmar depois = confirmed; confirmado que volta a pendente por remarcação = só moved");
it("cancelar = cancelled; desfazer = reopened");
it("reabrir um concluído não vira confirmed");             // done -> confirmed: nenhuma linha
it("pedido do link: staff confirma = approved; staff cancela = refused; sistema cancela = cancelled");
it("mexer em preço, observação ou lembrete não grava nada");
it("conflito de horário (23P01) dentro do savepoint não deixa linha");
it("o autor não vaza para a transação seguinte");          // duas chamadas de withTenant seguidas, a 2ª sem autor
it("um salão não lê nem grava histórico do outro");        // no molde de reschedule-offers-rls.test.ts
it("app_user não apaga nem reescreve o histórico");        // delete e update de kind: permission denied
it("excluir o horário leva o histórico; excluir a profissional do banco deixa a linha com null");
```

- [ ] **Step 2:** `pnpm vitest run tests/db/appointment-events.test.ts` → FAIL (tabela inexistente).
- [ ] **Step 3: Migration.** Confirme que 0162 está livre em `origin/main` e nos PRs abertos; senão, o próximo livre. Comentário de rollback no topo. A sequência do `IDENTITY` não precisa de GRANT. O SQL abaixo já rodou num Postgres 16 descartável (23/12) com os casos do Step 1 que dependem só dele.

```sql
CREATE TABLE appointment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created','moved','professional_changed','confirmed','cancelled','reopened','approved','refused')),
  author_kind text NOT NULL CHECK (author_kind IN ('staff','client_link','client_whatsapp','ai','system')),
  author_user_id text,
  author_name text,
  from_starts_at timestamptz, to_starts_at timestamptz NOT NULL,
  from_professional_id uuid REFERENCES professionals(id) ON DELETE SET NULL,
  to_professional_id uuid REFERENCES professionals(id) ON DELETE SET NULL,
  from_status text, to_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz
);
CREATE INDEX appointment_events_appointment ON appointment_events (appointment_id, id);
CREATE INDEX appointment_events_tenant_created ON appointment_events (tenant_id, created_at);
CREATE INDEX appointment_events_to_notify ON appointment_events (created_at) WHERE notified_at IS NULL AND author_kind = 'staff';
GRANT SELECT, INSERT ON appointment_events TO app_user;
GRANT UPDATE (notified_at) ON appointment_events TO app_user;
-- ENABLE + FORCE ROW LEVEL SECURITY e a policy tenant_isolation iguais às da 0155

CREATE FUNCTION log_appointment_change() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  who text := coalesce(nullif(current_setting('app.author_kind', true), ''), 'system');
  what text[] := '{}';
  k text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    what := ARRAY['created'];
  ELSE
    IF NEW.starts_at IS DISTINCT FROM OLD.starts_at THEN what := array_append(what, 'moved');
    ELSIF NEW.professional_id IS DISTINCT FROM OLD.professional_id THEN what := array_append(what, 'professional_changed');
    END IF;
    IF OLD.awaiting_owner AND NOT NEW.awaiting_owner AND who = 'staff'
       AND NEW.status IN ('cancelled', 'pending_confirmation', 'confirmed') THEN
      what := array_append(what, CASE WHEN NEW.status = 'cancelled' THEN 'refused' ELSE 'approved' END);
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'cancelled' THEN what := array_append(what, 'cancelled');
      ELSIF OLD.status = 'cancelled' THEN what := array_append(what, 'reopened');
      ELSIF NEW.status = 'confirmed' AND OLD.status IN ('pending_confirmation', 'reschedule_requested')
        -- O link insere e confirma na mesma transação (now() é o início dela): já é o "Marcado"
        AND NOT EXISTS (SELECT 1 FROM appointment_events e WHERE e.appointment_id = NEW.id AND e.kind = 'created' AND e.created_at = now())
        THEN what := array_append(what, 'confirmed');
      END IF;
    END IF;
  END IF;
  FOREACH k IN ARRAY what LOOP
    INSERT INTO appointment_events (tenant_id, appointment_id, kind, author_kind, author_user_id, author_name,
      from_starts_at, to_starts_at, from_professional_id, to_professional_id, from_status, to_status)
    VALUES (NEW.tenant_id, NEW.id, k, who,
      nullif(current_setting('app.author_user_id', true), ''), nullif(current_setting('app.author_name', true), ''),
      OLD.starts_at, NEW.starts_at, OLD.professional_id, NEW.professional_id, OLD.status::text, NEW.status::text);
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER appointments_log_change AFTER INSERT OR UPDATE OF starts_at, professional_id, status, awaiting_owner
  ON appointments FOR EACH ROW EXECUTE FUNCTION log_appointment_change();

-- Salões que já existem ficam com a hora desta migration: "Sem registro antes de"
ALTER TABLE tenants ADD COLUMN history_since timestamptz NOT NULL DEFAULT now();
```

- [ ] **Step 4: Código.** `author.ts` como na interface; schema com comentários; em `withTenant`, com `author`, um `select set_config(...)` local para `app.author_kind`, `app.author_user_id` e `app.author_name` (vazio quando não é staff). Rode `pnpm db:migrate` no banco `_test`.
- [ ] **Step 5:** o comando do Step 2 mais `tests/db/tenancy.test.ts tests/db/billing-purge.test.ts tests/db/clients-delete.test.ts` → PASS.
- [ ] **Step 6: Commit** `feat(agenda): histórico de mudanças do horário no banco`

---

### Task 2: Cada caminho diz quem fez

**Files:** Modify os da tabela abaixo e `src/features/public-booking/approval.ts` · Test `tests/db/appointment-events-authors.test.ts`, `tests/unit/change-author-sites.test.ts`

**Interfaces — Consumes:** `staffAuthor`, `CLIENT_LINK`, `CLIENT_WHATSAPP`, `SYSTEM`, `withTenant(..., author)` (Task 1).

| Onde | Autor |
|---|---|
| `appointments/actions.ts`: `createAppointment`, `rescheduleAppointment`, `editAppointmentAction`, `editAppointmentDetailsAction`, `updatePayment`, `updateStatus`, `updateStatuses` | `staffAuthor(me)` |
| `fixed-slots/actions.ts`: `bookAllAction`, `createFixedSlotAction`, `updateFixedSlotAction`, `endFixedSlotAction`, `resolveMissAction` | `staffAuthor(me)` |
| `team/actions.ts`: chamada de `deactivateProfessional` · `public-booking/actions.ts`: aprovar e recusar | `staffAuthor(me)` |
| `public-booking/book.ts`: a transação que chama `insertAppointment` | `CLIENT_LINK` |
| `waitlist/answer.ts`: `bookInTx` · `reschedule-offers/answer.ts`: a transação do `moveAppointment` · `messaging/inbound.ts`: a do `STATUS_FOR[applied]` | `CLIENT_WHATSAPP` |
| `fixed-slots/run.ts`, `public-booking/holds.ts`, `appointments/auto-done-run.ts` | `SYSTEM` |

- [ ] **Step 1: Testes que falham.** `change-author-sites.test.ts` lê `src/features/**/*.ts`: todo arquivo que chama `withTenant(` e importa `insertAppointment`, `setStatus`, `moveAppointment`, `editAppointment`, `editDetails` ou `autoConcludePast` de `appointments/core`, `deactivateProfessional` de `team/core`, `approvePublicBooking` ou `refusePublicBooking` de `public-booking/approval`, ou `bookAll`, `createFixedSlot`, `updateFixedSlot`, `endFixedSlot`, `resolveMiss` de `fixed-slots/core`, precisa citar `staffAuthor(`, `CLIENT_LINK`, `CLIENT_WHATSAPP` ou `SYSTEM`. A falha lista os arquivos.
  Em `appointment-events-authors.test.ts`, com a sessão simulada como em `fixed-slots-actions.test.ts`:

```ts
it("a gerente marca, muda e cancela pelo app");        // created, moved, cancelled: staff, nome da gerente
it("link do cliente");                                 // [created] client_link
it("aceite da lista de espera e da oferta de remarcação"); // created e moved: client_whatsapp
it("cliente confirma o lembrete");                     // confirmed: client_whatsapp
it("aprovar sem cobrar, aprovar com sinal e recusar"); // approved | approved | [refused], sem approved antes
it("duas pessoas decidem ao mesmo tempo: uma vence, a outra recebe NOT_FOUND e há uma linha só");
it("reserva do link vencida sem pagar");               // cancelled: system
it("horário fixo criado na folha");                    // N created: staff
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/change-author-sites.test.ts tests/db/appointment-events-authors.test.ts` → FAIL.
- [ ] **Step 3: Implementar** a tabela. Em `refusePublicBooking`, troque o UPDATE que tira `awaiting_owner` por `select ... for update` com o mesmo `where` (sem linha = `NOT_FOUND`); quem tira a marca passa a ser o `setStatus`, no mesmo UPDATE do cancelamento. Sem isso a trigger gravaria "aprovado" antes de "cancelado". Atualize o comentário da função.
- [ ] **Step 4:** o comando do Step 2 mais `tests/db/public-awaiting-owner.test.ts tests/db/public-holds.test.ts tests/db/waitlist-answer.test.ts tests/db/reschedule-offers.test.ts tests/db/whatsapp-inbound.test.ts tests/db/fixed-slots-actions.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(agenda): cada mudança de horário diz quem fez`

---

### Task 3: "Histórico" no cartão do horário

**Files:** Create `src/features/appointment-history/text.ts`, `store.ts`, `actions.ts`, `AppointmentHistorySheet.tsx` · Modify `src/features/appointments/AppointmentCard.tsx` · Test `tests/unit/appointment-history-text.test.ts`, `tests/db/appointment-history.test.ts`, `tests/e2e/historico-horario.spec.ts`

**Interfaces — Produces:**

```ts
// text.ts
export type EventRow = { id: number; appointmentId: string; kind: EventKind; authorKind: ChangeAuthor["kind"]; authorUserId: string | null; authorName: string | null;
  fromStartsAt: Date | null; toStartsAt: Date; fromProfessionalId: string | null; toProfessionalId: string | null;
  fromStatus: string | null; toStatus: string; createdAt: Date };
export type HistoryEntry = { id: number; kind: EventKind; title: string; who: string; when: string };
export const slotText = (d: Date): string;   // openingLabel(todayStr(d), formatTime(d)) → "qui 24/12 · 14h"
export function historyEntry(e: EventRow, names: ReadonlyMap<string, string>): HistoryEntry;
// store.ts
export function listEvents(tx: Tx, appointmentId: string): Promise<EventRow[]>; // ordem de id
// actions.ts
export type HistoryView = { entries: HistoryEntry[]; noRecordBefore: string | null };
export async function loadAppointmentHistory(id: string): Promise<ActionResult<HistoryView>>;
```

- [ ] **Step 1: Testes que falham.** Frases (`title` / `who`), com Ana e Bia como profissionais e `when` = `"23/12 às 14:05"`:

| Linha | `title` |
|---|---|
| created | `Marcado para qui 24/12 · 14h` |
| moved | `Mudou de qui 24/12 · 14h para sex 25/12 · 10h` |
| moved com outra profissional | `Mudou de qui 24/12 · 14h com Ana para sex 25/12 · 10h com Bia` |
| professional_changed | `Passou de Ana para Bia` |
| confirmed, cancelled, reopened | `Confirmado`, `Cancelado`, `Voltou para a agenda` |
| approved, refused | `Pedido aprovado`, `Pedido recusado` |

  `who`: staff `Por Carla` (sem nome: `Por alguém da equipe`); `Pelo cliente, no link`; `Pelo cliente, no WhatsApp`; `Pela IA`; system `Automático`. Profissional que não existe mais: `outra profissional`.
  No banco: horário com `created` → `noRecordBefore` null; horário sem `created` → `"Sem registro antes de 23/12/2026"` pela data de `tenants.history_since`, mesmo que já tenha outras linhas; profissional só abre os da própria agenda (`FORBIDDEN` nos da outra); id de outro salão → `NOT_FOUND`; id inválido → `VALIDATION`; autora removida da equipe continua com o nome.
- [ ] **Step 2:** `pnpm vitest run tests/unit/appointment-history-text.test.ts tests/db/appointment-history.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** A action usa `requireTenant` (conta em "só consulta" também lê) e `mayEditAppointments`. A lista vem do mais novo para o mais antigo. A folha segue `clients/HistorySheet.tsx` (`Drawer.NestedRoot` quando `nested`, `sheetClass`, `SHEET_SCROLL`, `SidePanelClose`), título "Histórico do horário", carrega ao abrir e tem carregando, erro com "Tentar de novo" e a nota `noRecordBefore` no fim. No cartão, um botão de linha inteira "Histórico" com o ícone `clock`, depois das ações de status, em todos os status.
- [ ] **Step 4: E2E** `historico-horario.spec.ts`: marcar pela folha, remarcar, abrir o cartão → "Histórico" mostra "Mudou de ..." acima de "Marcado para ...", os dois "Por" quem está logado. `pnpm test:e2e tests/e2e/historico-horario.spec.ts --trace off` → PASS em celular e desktop.
- [ ] **Step 5:** o comando do Step 2 → PASS; `pnpm typecheck` limpo; prints em 375 e 1280 px e `webcode-design-review`.
- [ ] **Step 6: Commit** `feat(agenda): histórico no cartão do horário`

---

### Task 4: Avisos do cliente vão para a pessoa certa

**Files:** Modify `public-booking/book.ts`, `holds.ts`, `bell.ts`, `actions.ts`, `reschedule-offers/answer.ts`, `expire.ts`, `reminders/run.ts`, `waitlist/answer.ts`, `waitlist/run.ts`, `messaging/inbound.ts` (todos em `src/features/`), `src/components/nav/NotificationBell.tsx` · Test `tests/db/client-push-team.test.ts`

**Interfaces:**
- Consumes: `appointmentRecipientsOf(tenantId, professionalId)` e `appointmentRecipients(members, professionalId)`, que já existem.
- Produces: `listRecentPublicBookings(tx, now, days, professionalId?: string)`; `expireRescheduleOffers(tx, now, push, members?: readonly Member[])`; `notifyWaitlist(tx, port, now, only?: ReadonlySet<string>)`.

- [ ] **Step 1: Testes que falham**, no molde de `payment-push-team.test.ts`, com dona, gerente, recepção, Ana e Bia inscritas. `who()` = quem recebeu.

| Situação | Recebe |
|---|---|
| Link marca com a Ana; pedido do link esperando ok da Ana; reserva da Ana vencida | ana, dona, gerente |
| Oferta de remarcação do horário da Bia: aceita, ocupada, "nenhum desses" e vencida | bia, dona, gerente |
| Lista de espera aceita (horário da Ana) | ana, dona, gerente |
| Lista de espera sem horário marcado (saiu, mudou preferência, conferir conversa, ocupado) | dona, gerente |
| Abriu horário para a lista (`runWaitlist`) | profissional padrão do salão, dona, gerente |
| Pedido solto de remarcar ou cancelar da Bia (`step.kind === "loose"`) | bia, dona, gerente |
| Leitura da equipe falha | todos, como hoje |

```ts
it("sino: a Ana só vê agendamento do link da agenda dela; dona, gerente e recepção veem todos");
it("a Ana aprova e recusa pedido da agenda dela; no da Bia recebe FORBIDDEN e nada muda");
```

- [ ] **Step 2:** `pnpm vitest run tests/db/client-push-team.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** A lista é lida antes de abrir a transação do envio. `releaseTenant` devolve `professionalId` em cada aviso. `notifyOwner` da lista de espera ganha o parâmetro `professionalId: string | null` (o do horário marcado; `null` nos outros casos). Em `inbound.ts`, o UPDATE do pedido solto devolve também `professionalId`. Em `reminders/run.ts`, `membersOf` só roda quando há push. `runWaitlist` usa `firstProfessionalId(tx)`, a mesma de `loadFreeSlots`, porque hoje os horários livres são só dela; a parte 1B troca isso.
  Em `approveInfoAction`, `approvePublicBookingAction` e `refusePublicBookingAction`, troque `canAs(writable, "agenda.edit")` por `mayActOnAppointment(writable, id)` depois de validar o id.
- [ ] **Step 4:** o comando do Step 2 mais `tests/db/public-book-notify.test.ts tests/db/public-holds.test.ts tests/db/reschedule-offers.test.ts tests/db/waitlist-answer.test.ts tests/db/waitlist-match.test.ts tests/db/loose-request-inbound.test.ts tests/db/avisos-profissional.test.ts` → PASS.
- [ ] **Step 5: Commit** `fix(avisos): link, lista de espera e remarcação avisam só quem é do horário`

---

### Task 5: Resultado final das mudanças e linhas no sino

**Files:** Create `src/features/appointment-history/changes.ts` · Modify `src/features/appointment-history/store.ts`, `src/features/notifications/core.ts`, `src/components/nav/NotificationBell.tsx` · Test `tests/unit/agenda-changes.test.ts`, `tests/db/agenda-bell.test.ts`

**Interfaces:**
- Consumes: `EventRow`, `slotText` (Task 3); `Member` de `push/recipients.ts`.
- Produces:

```ts
// changes.ts
export const SCHEDULE_KINDS = ["created", "moved", "professional_changed", "cancelled", "refused", "reopened"] as const;
export type NetChange = { effect: "added" | "moved" | "removed"; from: Date | null; to: Date | null; passedTo: string | null; last: EventRow };
/** null = a agenda do salão todo. `rows`: um horário, em ordem de id. */
export function netChangeFor(professionalId: string | null, rows: readonly EventRow[]): NetChange | null;
/** O que esta pessoa vê no sino para um horário. */
export function bellChangeFor(viewer: Member, rows: readonly EventRow[]): NetChange | null;
export function changeText(n: NetChange, clientName: string, names: ReadonlyMap<string, string>): { title: string; body: string };
// store.ts: agrupa por horário só SCHEDULE_KINDS desde `since`, com o cliente; horário já passado fica fora
export type ChangeGroup = { appointmentId: string; client: { id: string; name: string }; rows: EventRow[] };
export function listAgendaChanges(tx: Tx, now: Date, since: Date): Promise<ChangeGroup[]>;
// notifications/core.ts: Aviso["id"] ganha `agenda-${string}`
export function agendaChangeAvisos(items: { group: ChangeGroup; net: NetChange }[], names: ReadonlyMap<string, string>): Aviso[];
```

- [ ] **Step 1: Testes que falham.** Regra pura, com `r(kind, from, to, autor)`:

```ts
expect(net(ana, [created(14)])).toMatchObject({ effect: "added", to: h14 });
expect(net(ana, [moved(14, 15), moved(15, 14)])).toBeNull();            // arrastou e desfez
expect(net(ana, [cancelled(14), reopened(14)])).toBeNull();
expect(net(ana, [created(14), cancelled(14)])).toBeNull();              // nem chegou a existir para ela
expect(net(ana, [created(14), moved(14, 16)])).toMatchObject({ effect: "added", to: h16 });
expect(net(ana, [moved(14, 15)])).toMatchObject({ effect: "moved", from: h14, to: h15 });
expect(net(ana, [passed(ana, bia)])).toMatchObject({ effect: "removed", passedTo: bia });
expect(net(bia, [passed(ana, bia)])).toMatchObject({ effect: "added" });
expect(net(ana, [refused(14)])).toMatchObject({ effect: "removed", passedTo: null });
```

  `bellChangeFor`: última mudança feita por quem olha → null; gerente mexe na agenda da Ana → Ana vê, dona não vê, dona que atende vê na agenda dela; aceite pelo WhatsApp → a profissional e dona/gerente veem; `client_link` e `system` no começo da lista são ignorados (o link tem linha própria) e, se forem a última, null; recepção → sempre null.
  `changeText`: `Novo horário: Ana` / `qui 24/12 · 14h. Por Carla.` · `Horário de Ana mudou` / `De qui 24/12 · 14h para sex 25/12 · 10h. Por Carla.` · `Horário de Ana saiu da sua agenda` / `qui 24/12 · 14h passou para Bia. Por Carla.` · `Horário de Ana foi cancelado` / `qui 24/12 · 14h. Por Carla.` Autor pelo WhatsApp: `Pelo WhatsApp.`; IA: `Pela IA.`
  No banco: horizonte de 72 h, no máximo 10 linhas, mais nova primeiro, só horário futuro, outro salão nunca aparece.
- [ ] **Step 2:** `pnpm vitest run tests/unit/agenda-changes.test.ts tests/db/agenda-bell.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** O núcleo da regra:

```ts
const OPEN = new Set(["pending_confirmation", "confirmed", "reschedule_requested"]);
const first = rows[0], last = rows.at(-1);
const mine = (pro: string | null) => professionalId === null || pro === professionalId;
const was = first.fromStatus !== null && OPEN.has(first.fromStatus) && mine(first.fromProfessionalId);
const is = OPEN.has(last.toStatus) && mine(last.toProfessionalId);
// !was && is = added; was && !is = removed (passedTo = last.toProfessionalId se continua aberto); os dois e hora diferente = moved
```

  `bellChangeFor` corta as linhas antes da primeira de `staff` ou `client_whatsapp`; com a última de `client_whatsapp`, dona e gerente usam `netChangeFor(null, …)`; nos demais casos vale a própria agenda (sem profissional ligada = null). No sino, `href` = `publicBookingUrl(to ?? from)`, tom `info` e ícones `calendar`, `reschedule` e `userX`. `NotificationBell` faz uma leitura a mais, em paralelo com as outras, e passa `ownAgendaId(me)` ao link (Task 4).
- [ ] **Step 4:** mesmo comando mais `tests/unit/notifications.test.ts tests/unit/waitlist-avisos.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(avisos): mudança na agenda aparece no sino de quem atende`

---

### Task 6: Celular da profissional quando a equipe mexe na agenda dela

**Files:** Create `src/features/appointment-history/push-rules.ts`, `push-run.ts` · Modify `src/worker/index.ts` · Test `tests/unit/agenda-push-rules.test.ts`, `tests/db/agenda-push-run.test.ts`

**Interfaces:**
- Consumes: `netChangeFor`, `changeText`, `SCHEDULE_KINDS` (Task 5); `isQuietHour`, `nextSendable` (`reminders/quiet.ts`); `sendToAll`; `membersOf`.
- Produces: `UNDO_SETTLE_MS = 20_000`; `mayRingNow(now: Date, starts: readonly Date[]): boolean`; `runAgendaChangePush(push: PushPort, now?: Date): Promise<PushRun>`.

- [ ] **Step 1: Testes que falham.** `mayRingNow` (Brasília): 15h → true; 23h com horário amanhã 8h → true; 23h com amanhã 9h → false; 23h com 8h de depois de amanhã → false; 2h com hoje 8h30 → true; 6h → true.
  Na rodada, com os aparelhos da Task 4:

```ts
it("gerente marca para a Ana: só a Ana recebe, uma vez, mesmo rodando duas vezes");
it("a Ana marca para ela mesma: ninguém recebe");
it("mudança com menos de 20 s espera a próxima rodada");
it("arrastar e desfazer: ninguém recebe e a linha fica resolvida");
it("passou da Ana para a Bia: a Ana lê que saiu, a Bia lê que entrou");
it("horário marcado pelo link ontem e movido hoje pela gerente: a Ana lê 'mudou', não 'novo'");
it("4 horários de uma vez: um aviso '4 mudanças na sua agenda'");
it("23h para 15h de amanhã: espera; às 6h sai; cancelado às 23h30 antes de sair: nada toca");
it("horário que já passou, ou mudança com mais de 24 h: resolve sem tocar");
it("a cliente mudou por último pelo WhatsApp: resolve sem tocar, o caminho dela já avisou");
it("confirmar ou aprovar pelo app: resolve sem tocar e o salão não volta na rodada seguinte");
it("profissional sem login: ninguém recebe; dona que atende recebe a dela");
it("aparelho que falha não impede o do lado nem repete na rodada seguinte");
it("erro num salão não para os outros");
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/agenda-push-rules.test.ts tests/db/agenda-push-run.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** `mayRingNow`: fora do silêncio, true; no silêncio, true se algum horário é antes de `nextSendable(now)` + 3 h. A rodada:
  1. Fora de `withTenant`: salões com linha de `staff` sem `notified_at` e com mais de 20 s (índice parcial). Para cada um, `membersOf`.
  2. Na transação: linhas de `SCHEDULE_KINDS` sem `notified_at` desses horários, a partir da primeira de `staff`, com `for update skip locked`. Pula o horário cuja linha mais nova tem menos de 20 s ou que `mayRingNow` segura (olha `from` e `to`). Nos outros, grava `notified_at` em todas as linhas sem aviso do horário, inclusive as de outros tipos, e calcula os avisos: para cada profissional citada em `from` ou `to`, `netChangeFor`; destino = logins ligados a ela, menos o autor da última linha. Sem linha de `SCHEDULE_KINDS`, ou com a última feita por quem não é `staff`, só resolve.
  3. Depois do commit, `sendToAll` por pessoa: uma mudança usa `changeText` e `publicBookingUrl`; duas ou mais, `N mudanças na sua agenda` / `Toque para ver no sino.` com `/agenda`. `tag: "agenda-mudou"`. Marcar antes de enviar é de propósito: melhor perder um aviso (ele fica no sino) do que repetir.
- [ ] **Step 4: Worker.** Fila `agenda-changes`, `* * * * *`, sem push configurado só loga `agenda_changes_skipped`; loga contagens quando houve envio ou falha.
- [ ] **Step 5:** o comando do Step 2 → PASS. `explain` da consulta do passo 1 no banco `_test` usa `appointment_events_to_notify`.
- [ ] **Step 6: Commit** `feat(avisos): a profissional recebe no celular o que a equipe mudou na agenda dela`

---

### Task 7: Documentação, conferência e PR

**Files:** Modify `docs/modulos/avisos-push.md`, `docs/modulos/agenda/cartao-e-status.md`, `docs/modulos/agendamento-online/confirmar-e-aprovar.md`, `docs/modulos/equipe/permissoes.md`, `docs/modulos/_ligacoes.md`

- [ ] **Step 1:** registrar: a trigger é a única que grava histórico; toda gravação nova de horário passa o autor em `withTenant`; tabela de quem recebe o quê; silêncio e 20 s do Desfazer; a profissional aprova os próprios pedidos. Tirar o que ficou errado nas fichas.
- [ ] **Step 2:** em paralelo, `pnpm typecheck`, `pnpm lint` e `pnpm test`; depois `pnpm test:e2e --trace off` → tudo verde. `graphify update .`.
- [ ] **Step 3:** revisão com `security-audit` na migration, em `withTenant` e nas actions novas: RLS, histórico de outra agenda, nome no log.
- [ ] **Step 4: Commit** `docs(agenda): histórico e destinatários dos avisos`, push e PR rascunho com os prints. A descrição avisa: a migration cria trigger em `appointments` e entra no deploy, precisa do OK do Fernando; web e worker são publicados juntos; para desligar em emergência, `DROP TRIGGER appointments_log_change ON appointments;` (a agenda segue normal, só para de registrar).

## Fora desta parte

- Selo "Pela IA", níveis por profissional, telas da profissional e avisos de conversa: partes 2 e 3. O autor `ai` já nasce aceito.
- Agenda de todas as profissionais no link e na lista de espera: parte 1B.
- Avisos de dinheiro que ainda vão para todos (estorno, valor diferente, link agendado que falhou): o desenho não cita. Fica anotado em `docs/modulos/_dividas.md`.
- Branch `claude/link-acoes-cliente`: quem entrar por último passa `CLIENT_LINK` na gravação do link; o teste da Task 2 acusa se faltar.
