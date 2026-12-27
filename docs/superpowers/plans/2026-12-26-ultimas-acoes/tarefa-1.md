# Task 1: Registrar concluído, falta e reabertura

**Files:**
- Create: `src/db/migrations/00NN_recent_actions.sql`
- Modify: `src/db/schema.ts` (`appointmentEvents.kind` e índices de `appointmentEvents` e `clientLedger`), `src/features/appointment-history/text.ts`
- Test: `tests/db/appointment-events.test.ts`, `tests/unit/agenda-changes.test.ts`

**Interfaces, Produces:** `EventKind` ganha `"done" | "no_show" | "resumed"`.

- [ ] **Step 1: testes que falham.** Em `appointment-events.test.ts`, o teste "reabrir um concluído não vira confirmed" passa a esperar o novo registro, e entram os outros:

```ts
it("concluir e reabrir = done e resumed", async () => {
  const id = await book(CARLA);
  await set(id, { status: "done" }, CARLA);
  await set(id, { status: "confirmed" }, CARLA);
  expect(await kinds(id)).toEqual(["created", "done", "resumed"]);
});
it("falta = no_show; falta que vira cancelado = cancelled", async () => {
  const id = await book(CARLA);
  await set(id, { status: "no_show" }, CARLA);
  await set(id, { status: "cancelled" }, CARLA);
  expect(await kinds(id)).toEqual(["created", "no_show", "cancelled"]);
});
it("concluído direto de cancelado continua reopened", async () => {
  const id = await book(CARLA);
  await set(id, { status: "cancelled" }, CARLA);
  await set(id, { status: "done" }, CARLA);
  expect(await kinds(id)).toEqual(["created", "cancelled", "reopened"]);
});
```

Em `agenda-changes.test.ts`: `expect(SCHEDULE_KINDS).not.toContain(k)` para `done`, `no_show` e `resumed` (é o que mantém sino e celular calados).

- [ ] **Step 2:** `pnpm test tests/db/appointment-events.test.ts` → FAIL (`["created"]`).
- [ ] **Step 3: migration.** Cabeçalho com o que faz e como desfazer, no estilo da `0162`. Conteúdo:
  - troca o CHECK de `kind` (confira o nome com `\d appointment_events`; o padrão é `appointment_events_kind_check`) por um com os três tipos;
  - `CREATE OR REPLACE FUNCTION log_appointment_change()`: cópia da `0162`, mudando só o bloco de status para esta ordem:

```sql
IF NEW.status = 'cancelled' THEN what := array_append(what, 'cancelled');
ELSIF OLD.status = 'cancelled' THEN what := array_append(what, 'reopened');
ELSIF NEW.status = 'done' THEN what := array_append(what, 'done');
ELSIF NEW.status = 'no_show' THEN what := array_append(what, 'no_show');
ELSIF OLD.status IN ('done', 'no_show') THEN what := array_append(what, 'resumed');
ELSIF NEW.status = 'confirmed' AND OLD.status IN ('pending_confirmation', 'reschedule_requested')
  AND NOT EXISTS (/* igual à 0162 */) THEN what := array_append(what, 'confirmed');
END IF;
```

  - `CREATE INDEX appointment_events_author ON appointment_events (tenant_id, author_user_id, created_at DESC) WHERE author_kind = 'staff';`
  - `CREATE INDEX client_ledger_author ON client_ledger (tenant_id, created_by, created_at DESC) WHERE kind = 'payment';`
- [ ] **Step 4:** `schema.ts` igual à migration. Em `text.ts`, `title()`: `done` = "Concluído", `no_show` = "Marcado como falta", `resumed` = "Reaberto".
- [ ] **Step 5:** `pnpm db:migrate` no banco `_test`; `pnpm test tests/db/appointment-events.test.ts tests/db/appointment-history.test.ts tests/unit/agenda-changes.test.ts && pnpm typecheck` → PASS. Se outro teste contava linhas do histórico depois de concluir, atualize a contagem.
- [ ] **Step 6:** commit `feat(historico): registra concluído, falta e reabertura`.
