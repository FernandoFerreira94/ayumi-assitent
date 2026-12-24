# Task 1: Gravar o período

**Files:** Create `src/features/blocks/days.ts` · Modify `src/features/blocks/schema.ts`, `core.ts`, `actions.ts` · Test `tests/unit/block-days.test.ts` (novo), `tests/db/block-days.test.ts` (novo)

**Interfaces (Produces):**

```ts
// days.ts (puro)
export const MAX_BLOCK_DAYS = 90;
export type DayRange = { from: string; to: string; days: number }; // YYYY-MM-DD, inclusivo
export function daysBetween(from: string, to: string): number;      // inclusivo: mesmo dia = 1
export function wholeDays(b: { startsAt: Date; endsAt: Date }): DayRange | null; // null se não for de 00:00 a 00:00
export function clipToDay(b: { startsAt: Date; endsAt: Date }, date: string): Span; // minutos 0..1440
export function daysLabel(n: number): string;                       // "1 dia", "10 dias"
export function returnDay(to: string, week?: Day[]): string;        // próximo dia aberto; sem week ou tudo fechado = dia seguinte
export function rangeText(from: string, to: string, week?: Day[]): string;
// schema.ts
export type DaysBlockInput = { date: string; endDate: string; reason?: string };
export const daysBlockInput; // endDate ausente = date
// core.ts
export type BlockClash = { id: string; clientName: string; serviceName: string; startsAt: Date };
export function listClashes(tx: Tx, input: { date: string; endDate: string }, professionalId: string | null, now?: Date): Promise<BlockClash[]>;
export function insertDaysBlock(tx: Tx, tenantId: string, input: DaysBlockInput, professionalId: string | null, force?: boolean): Promise<ActionResult<{ id: string }>>;
// actions.ts
export function blockClashes(date: string, endDate: string, professionalId?: string): Promise<ActionResult<{ total: number; items: BlockClash[] }>>; // items: até 5
```

`createBlock` ganha os campos `mode` (`"days"`; ausente = horário, como hoje), `endDate` e `force` (`"1"`).

- [ ] **Step 1: Testes puros que falham** em `tests/unit/block-days.test.ts`

```ts
const at = (d: string, t = "00:00") => toInstant(d, t);
it("reconhece dias inteiros, inclusive virando o ano", () => {
  expect(wholeDays({ startsAt: at("2026-12-28"), endsAt: at("2027-01-06") })).toEqual({ from: "2026-12-28", to: "2027-01-05", days: 9 });
  expect(wholeDays({ startsAt: at("2027-01-05"), endsAt: at("2027-01-06") })).toEqual({ from: "2027-01-05", to: "2027-01-05", days: 1 });
  expect(wholeDays({ startsAt: at("2027-01-05", "12:00"), endsAt: at("2027-01-05", "13:00") })).toBeNull();
  expect(wholeDays({ startsAt: at("2027-01-05"), endsAt: at("2027-01-06", "10:00") })).toBeNull();
});
it("recorta no dia mostrado", () => {
  const b = { startsAt: at("2027-01-05", "20:00"), endsAt: at("2027-01-07", "10:00") };
  expect(clipToDay(b, "2027-01-05")).toEqual({ start: 1200, end: 1440 });
  expect(clipToDay(b, "2027-01-06")).toEqual({ start: 0, end: 1440 });
  expect(clipToDay(b, "2027-01-07")).toEqual({ start: 0, end: 600 });
});
it("texto do período", () => {
  expect(rangeText("2027-01-05", "2027-01-14")).toBe("De ter, 05/01 a qui, 14/01. Volta na sex, 15/01.");
  expect(rangeText("2027-01-05", "2027-01-05")).toBe("Ter, 05/01. Volta na qua, 06/01.");
  expect(rangeText("2027-01-05", "2027-01-15")).toContain("Volta no sáb, 16/01.");
});
it("a volta pula dia fechado", () => {
  // DEFAULT_HOURS: domingo fechado
  expect(returnDay("2027-01-16", DEFAULT_HOURS)).toBe("2027-01-18");
  expect(returnDay("2027-01-16")).toBe("2027-01-17");
  expect(returnDay("2027-01-16", Array(7).fill(null))).toBe("2027-01-17");
});
it("limite de 90 dias e fim antes do começo", () => {
  expect(daysBlockInput.safeParse({ date: "2027-01-01", endDate: "2027-03-31" }).success).toBe(true); // 90
  expect(daysBlockInput.safeParse({ date: "2027-01-01", endDate: "2027-04-01" }).success).toBe(false); // 91
  expect(daysBlockInput.safeParse({ date: "2027-01-05", endDate: "2027-01-04" }).success).toBe(false);
  expect(daysBlockInput.parse({ date: "2027-01-05" })).toMatchObject({ endDate: "2027-01-05" });
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/block-days.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar `days.ts` e `daysBlockInput`.** Dias da semana: `dom, seg, ter, qua, qui, sex, sáb`; "no" para dom e sáb, "na" para os demais. Erro de período com `path: ["endDate"]`. `reason` com a mesma regra do `blockInput` (extrair a constante).
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Testes de banco que falham** em `tests/db/block-days.test.ts`, com a montagem de `tests/db/block-professional.test.ts` (dona, `p1`, `p2`) mais cliente e serviço de 60 min. Casos:

| Teste | Espera |
|---|---|
| `createBlock` `mode=days`, 05/01 a 14/01/2030 | 1 linha em `blocks`, `starts_at` = 05/01 00:00 e `ends_at` = 15/01 00:00 (UTC-3) |
| atendimento confirmado em 06/01 e sem `force` | `HAS_APPOINTMENTS`, 0 linhas |
| o mesmo com `force=1` | `ok`, e o atendimento continua `confirmed` |
| `blockClashes` com 7 confirmados no período | `total: 7`, 5 `items` em ordem de horário |
| `listClashes` com um `done`, um `no_show`, um `cancelled` e um confirmado que terminou antes de `now` | `[]` |
| bloqueio só da `p2`, com cliente marcado só na `p1` | `ok` sem `force` |
| login de profissional `p1` pedindo `blockClashes` da `p2` | devolve só os da `p1` |
| `mode` ausente, `force=1`, horário em cima de atendimento | `HAS_APPOINTMENTS` (Horário não força) |
| `loadFreeSlots` de 04/01 a 15/01 depois do bloqueio | nenhum dia de 05 a 14 |
| `insertAppointment` em 08/01 10:00 | `SLOT_TAKEN` |

- [ ] **Step 6:** `pnpm vitest run tests/db/block-days.test.ts` → FAIL.
- [ ] **Step 7: Implementar core e actions.** `insertDaysBlock` faz `lockTenant` antes de ler os marcados. `listClashes` filtra `pending_confirmation`, `confirmed` e `reschedule_requested` com `endsAt > now`. Em `actions.ts`, a escolha de quem é bloqueado (hoje no começo de `createBlock`) vira uma função interna usada também por `blockClashes`, com a mesma checagem `canAs(me, "agenda.edit", ...)`.
- [ ] **Step 8:** `pnpm vitest run tests/db/block-days.test.ts tests/db/block-professional.test.ts tests/db/tenancy.test.ts tests/db/professional-schedule.test.ts` → PASS.
- [ ] **Step 9: Commit** `feat(blocks): bloqueia dias inteiros em um registro`
