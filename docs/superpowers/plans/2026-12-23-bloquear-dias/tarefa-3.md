# Task 3: Faixa na agenda e remover

**Files:** Create `src/features/blocks/DayBlockBanner.tsx` · Modify `src/features/appointments/DaySchedule.tsx`, `AgendaDay.tsx`, `agenda-grid.ts`, `src/features/blocks/BlockCard.tsx` · Test `tests/unit/agenda-grid.test.ts`, `tests/unit/day-block-banner.test.tsx` (novo), `tests/unit/block-card.test.tsx` (novo)

**Interfaces:**
- Consumes: `wholeDays`, `clipToDay`, `daysLabel`, `DayRange`, `listClashes`, `createBlock` com `mode=days`.
- Produces:

```ts
// AgendaDay.tsx: AgendaBlock ganha
range?: DayRange | null; // dia inteiro: vai para a faixa, não para a grade
clashes?: number;        // clientes ainda marcados no período
// agenda-grid.ts
export function withoutHeld(others: Occupant[], from: Span): Occupant[]; // tira bloqueios que já cruzavam `from`
// DayBlockBanner.tsx
export function DayBlockBanner(p: { block: AgendaBlock; who?: string; onOpen: () => void }): JSX.Element;
// BlockCard: Props ganha
professionalId?: string | null; range?: DayRange | null; clashes?: number;
```

- [ ] **Step 1: Testes que falham.**
  - `agenda-grid`: `withoutHeld` tira o bloqueio que cobre `from`, mantém atendimentos e mantém o bloqueio que não cruza `from`.
  - Faixa: motivo "Viagem", 05/01 a 14/01 → "Viagem · dia todo" e "De 05/01 a 14/01 (10 dias)"; um dia só → sem a segunda linha; sem motivo → "Bloqueado · dia todo"; `who="Bia"` → aparece "Bia"; toque chama `onOpen`.
  - `BlockCard` com `range` de 10 dias e `clashes: 3` → "De ter, 05/01 a qui, 14/01 · 10 dias", "3 clientes ainda marcados nesses dias." e "Remover os 10 dias"; um dia → "Remover o dia"; `clashes: 0` → sem a linha de clientes; `clashes: 1` → "1 cliente ainda marcado nesses dias."
  - Desfazer com `range` e `professionalId: "p2"` chama `createBlock` com `mode=days`, `date`, `endDate`, `force=1`, `reason` e `professionalId=p2`. Sem `range`, com `date`, `start`, `end` e `professionalId`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/agenda-grid.test.ts tests/unit/day-block-banner.test.tsx tests/unit/block-card.test.tsx` → FAIL.
- [ ] **Step 3: `DaySchedule`.** `...clipToDay(b, date)` no lugar de `span(...)` nos bloqueios; `range` só quando `source === "app"`; `clashes` com `listClashes` só para quem tem `range`, dentro do mesmo `withTenant`. `gridWindow` recebe os atendimentos e só os bloqueios sem `range`.
- [ ] **Step 4: `AgendaDay`.** Faixas acima da linha do dia e do `TeamDayList`, uma por bloqueio com `range`; `who` = nome da coluna quando há `team` e o bloqueio é de uma pessoa. Bloqueio com `range` sai da grade, da `TeamDayList` e de `spans`, mas continua em `occupants` (o toque no vazio avisa "Choca com viagem"). Ao esticar pela bolinha de baixo (`mode === "bottom"`), conferir contra `withoutHeld(movable, g.from)`; mover e a bolinha de cima seguem recusados. Na folha de detalhe, título "Agenda bloqueada" e descrição sem o "00:00–24:00".
- [ ] **Step 5: `BlockCard`** conforme os testes. Alvo da faixa e do botão ≥ 44 px; ícone de cadeado que já existe no card.
- [ ] **Step 6:** `pnpm vitest run tests/unit` → PASS.
- [ ] **Step 7: Commit** `feat(agenda): faixa de dia bloqueado e remover o período`
