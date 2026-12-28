# Tarefa 2: Guardar o feriado como folga

**Files:** Create `src/db/migrations/<n>_holidays_off.sql`, `src/features/holidays/core.ts`, `run.ts`, `actions.ts` · Modify `src/db/schema.ts`, `src/worker/index.ts`, `src/features/salon/actions.ts`, `src/features/owner-notices/actions.ts`, `src/features/billing/purge.ts` · Test `tests/db/holidays.test.ts`

**Interfaces**
- Consumes: `daysOffBetween` (Tarefa 1); `lockTenant`, `listClashes` (`blocks/core`); `dayRange`, `addDays`, `todayStr`.
- Produces:
  - `placeOf(t): { city: string | null; state: string | null }`: endereço se tem cidade e UF; senão `city`/`state`.
  - `syncHolidays(tx: Tx, tenantId: string, now?: Date): Promise<{ added: number; removed: number }>`
  - `setHolidaysOff(tx, tenantId, on: boolean, now?): Promise<void>`
  - `setHolidayOpen(tx, tenantId, date: string, open: boolean, now?): Promise<ActionResult>`
  - `listHolidays(tx, now?): Promise<{ date: string; name: string; scope: DayOff["scope"]; open: boolean; clients: number }[]>`
  - `runHolidays(now?): Promise<{ added: number; removed: number; failed: number }>`
  - ações `saveHolidaysOff(on: boolean)` e `saveHolidayOpen(date: string, open: boolean)`, ambas `ActionResult`.

- [ ] **Step 1: Migration** (com o rollback no comentário)

```sql
ALTER TABLE tenants ADD COLUMN holidays_off boolean NOT NULL DEFAULT true;
GRANT UPDATE (holidays_off) ON tenants TO app_user;
ALTER TABLE blocks DROP CONSTRAINT blocks_source_check;
ALTER TABLE blocks ADD CONSTRAINT blocks_source_check CHECK (source IN ('app', 'google', 'icloud', 'holiday'));
CREATE UNIQUE INDEX blocks_holiday_day ON blocks (tenant_id, external_uid) WHERE source = 'holiday';
ALTER TABLE owner_notices ADD COLUMN answered_at timestamptz;
ALTER TABLE owner_notices DROP CONSTRAINT owner_notices_kind_check;
ALTER TABLE owner_notices ADD CONSTRAINT owner_notices_kind_check
  CHECK (kind IN ('day_off', 'morning', 'day_end', 'week', 'holiday', 'good_morning', 'holiday_off'));
```

  Conferir se um índice único existente em `external_uid` (0032, 0061) aceita a linha. `external_uid` = a data do feriado; `reason` = o nome.
- [ ] **Step 2: Testes que falham** (`now` = 2027-03-10, endereço São José dos Campos/SP)
  - `cria as folgas`: há linha de `2027-03-19`, dia inteiro, `professionalId` null; `loadFreeSlots` não devolve 19/03; `insertAppointment` em 19/03 → `SLOT_TAKEN`.
  - `rodar de novo não duplica`: 2ª chamada → `{ added: 0, removed: 0 }`.
  - `aberto continua aberto`: `setHolidayOpen(…, true)`, `syncHolidays`, desligar e religar → `open: true` e há vagas em 19/03.
  - `cliente marcado fica`: atendimento em 19/03 antes da 1ª sincronização → status igual, folga criada, `clients: 1`.
  - `troca de cidade`: abrir 21/04, mudar o endereço para Curitiba/PR e sincronizar → 19/03 some, 08/09 aparece, 21/04 segue aberto.
  - `desligado`: `setHolidaysOff(false)` → nenhuma folga futura não aberta; `syncHolidays` não recria.
  - `passado intocado`: linha de feriado de ontem não é removida.
  - `endereço vale mais que o celular`: endereço SP e localização RJ → feriados de SP.
  - `horário fixo`: miss `blocked` do dia é apagado ao abrir; `fillWindow` seguinte marca.
  - `isolamento`: outro estúdio não vê nem abre as linhas (RLS). Profissional e recepção → `FORBIDDEN`.
- [ ] **Step 3:** `pnpm vitest run tests/db/holidays.test.ts` → FAIL.
- [ ] **Step 4: Implementar.** `syncHolidays`: `lockTenant`; opção desligada → apaga as futuras não abertas; ligada → insere as que faltam (`onConflictDoNothing`), atualiza o nome mudado e apaga as futuras que saíram do calendário. `setHolidayOpen` só aceita data futura ou hoje existente em `source = 'holiday'` (senão `NOT_FOUND`); abrir também apaga `fixed_slot_misses` com `reason = 'blocked'` da data.
- [ ] **Step 5: Quem chama.** Fila `holidays` no worker às 00:05 BRT (`5 3 * * *`, antes do horário fixo) e uma vez ao subir o worker; ao salvar o endereço (`salon/actions`), `saveDeviceLocation` e `clearLocation`. Falha da sincronização não derruba o salvamento (log `holidays_sync_failed`). As ações fazem `revalidatePath` de `/agenda`, `/calendario`, `/vagas` e `/ajustes`.
- [ ] **Step 6:** testes da tarefa, `block-days`, `block-professional`, `fixed-slots*` e `free-slots` → PASS.
- [ ] **Step 7: Commit** `feat(feriados): feriado vira folga na agenda`
