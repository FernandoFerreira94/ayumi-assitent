# Task 2: Quem já estava marcado continua editável

Com o dia bloqueado por cima, trocar serviço ou duração cairia em `SLOT_TAKEN`. O bloqueio que já cobria o atendimento não pode impedir a edição no mesmo início.

**Files:** Modify `src/features/blocks/core.ts`, `src/features/appointments/core.ts`, `src/features/calendar-feed/server.ts` · Test `tests/db/block-days.test.ts`, `tests/db/calendar-feed.test.ts`

**Interfaces:**
- Consumes: `insertDaysBlock` (Task 1).
- Produces: `overlapsBlock(tx, professionalId, startsAt, endsAt, held?: { startsAt: Date; endsAt: Date })`. Com `held`, ignora os bloqueios que já cruzavam esse intervalo.

- [ ] **Step 1: Testes que falham** em `tests/db/block-days.test.ts`: atendimento de 60 min em 06/01/2030 10:00, bloqueio forçado de 05/01 a 14/01.

| Ação | Espera |
|---|---|
| `moveAppointment` no mesmo início, fim às 11:30 | `ok` |
| `editAppointment` no mesmo início, com serviço de 90 min | `ok` |
| `editDetailsIn` com `durationMin: 90` | `ok` |
| `moveAppointment` para 06/01 14:00 | `SLOT_TAKEN` |
| `moveAppointment` no mesmo início, passando para outra profissional também bloqueada | `SLOT_TAKEN` |
| `moveAppointment` para 20/01 10:00 | `ok` |
| bloqueio de horário 11:00–12:00 noutro dia e esticar 10:00–11:00 até 11:30 | `SLOT_TAKEN` |

- [ ] **Step 2:** `pnpm vitest run tests/db/block-days.test.ts` → FAIL nos três primeiros.
- [ ] **Step 3: Implementar.** Nos três pontos de edição (`core.ts` 827, 937 e 1197), passar `held` = início e `blockedUntil` atuais só quando o início não muda e a profissional é a mesma. `insertAppointment` não passa `held`. Incluir no `select` os campos que faltarem.
- [ ] **Step 4:** mesmo comando mais `tests/db/reschedule.test.ts tests/db/public-change.test.ts` → PASS.
- [ ] **Step 5: Teste que falha** em `tests/db/calendar-feed.test.ts`: bloqueio de dias inteiros que começou 40 dias antes de `now` e termina 10 dias depois aparece no `feedIcs` (`block-<id>@bubbly`).
- [ ] **Step 6: Implementar:** em `feedRows`, trocar `gte(blocks.startsAt, from)` por `gt(blocks.endsAt, from)`.
- [ ] **Step 7:** `pnpm vitest run tests/db/calendar-feed.test.ts` → PASS.
- [ ] **Step 8: Commit** `fix(agenda): edita atendimento que já estava num dia bloqueado`
