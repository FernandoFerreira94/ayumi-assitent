# Task 4: Folha com os três modos

**Files:** Create `src/components/ui/DayRangePicker.tsx`, `src/features/blocks/BlockClashes.tsx` · Modify `src/features/blocks/NewBlockSheet.tsx`, `src/features/appointments/DaySchedule.tsx`, `src/features/dashboard/SideCards.tsx`, `src/features/dashboard/data.ts` · Test `tests/unit/day-range-picker.test.tsx` (novo), `tests/unit/new-block-sheet.test.tsx` (novo), `tests/e2e/bloqueios.spec.ts`

**Interfaces:**
- Consumes: `rangeText`, `daysLabel`, `daysBetween`, `MAX_BLOCK_DAYS`, `blockClashes`, `BlockClash`, `createBlock`; `monthGrid` de `DateField.tsx`.
- Produces:

```ts
export type PickedRange = { from: string; to: string | null };
export function nextRange(cur: PickedRange | null, day: string): PickedRange; // puro, exportado
export function DayRangePicker(p: { value: PickedRange | null; onChange: (v: PickedRange) => void; min: string; maxDays: number }): JSX.Element;
export function BlockClashes(p: { total: number; items: BlockClash[]; pending: boolean; onForce: () => void; onBack: () => void }): JSX.Element;
// NewBlockSheet ganha a prop
week?: Day[]; // expediente, para a data da volta
```

- [ ] **Step 1: Testes que falham do calendário.**

```ts
expect(nextRange(null, "2027-01-05")).toEqual({ from: "2027-01-05", to: null });
expect(nextRange({ from: "2027-01-05", to: null }, "2027-01-14")).toEqual({ from: "2027-01-05", to: "2027-01-14" });
expect(nextRange({ from: "2027-01-05", to: null }, "2027-01-05")).toEqual({ from: "2027-01-05", to: "2027-01-05" });
expect(nextRange({ from: "2027-01-05", to: null }, "2027-01-03")).toEqual({ from: "2027-01-03", to: null });
expect(nextRange({ from: "2027-01-05", to: "2027-01-14" }, "2027-01-20")).toEqual({ from: "2027-01-20", to: null });
```

  Na tela: dia antes de `min` desligado; com `from` marcado e sem `to`, dia além de `maxDays` desligado; dias das pontas com `aria-pressed="true"`; o meio tem no nome acessível "no período"; trocar de mês mantém o período.

- [ ] **Step 2: Testes que falham da folha** (com `createBlock` e `blockClashes` simulados):
  - Abre em Horário, com Início e Fim.
  - Dia todo → sem Início e Fim; envia `mode=days` e só `date`; toast "Dia bloqueado".
  - Vários dias → botão "Escolha os dias" desligado; depois de 05/01 e 14/01, mostra "10 dias bloqueados", o `rangeText` e "Bloquear 10 dias"; envia `endDate=2027-01-14`; toast "10 dias bloqueados".
  - `HAS_APPOINTMENTS` em Vários dias → chama `blockClashes` e mostra "7 clientes marcados nesses dias", 5 nomes e "e mais 2". "Bloquear e resolver depois" reenvia com `force=1`. "Voltar" mostra a folha com período e motivo preservados.
  - `HAS_APPOINTMENTS` em Horário → só a mensagem de hoje, sem `blockClashes`.
  - Com o aviso aberto, trocar de modo ou de pessoa fecha o aviso, e o próximo envio vai sem `force`.
- [ ] **Step 3:** `pnpm vitest run tests/unit/day-range-picker.test.tsx tests/unit/new-block-sheet.test.tsx` → FAIL.
- [ ] **Step 4: Implementar.** Título "Bloquear agenda"; descrição "Esse período some das vagas e do link de agendamento." Modos em `role="radiogroup"` com o `chip` de `booking-ui`. O visual do calendário é o do `DateField` (mês, setas, dias de 44 px); o meio do período usa `bg-soft`. A folha rola por dentro (`max-h` + `overflow-y-auto`) e o botão fica alcançável em 375 × 667. O aviso troca o conteúdo da mesma folha, sem folha por cima. Texto do aviso: "Ninguém é cancelado nem avisado sozinho. Esses horários continuam valendo até você resolver."
- [ ] **Step 5: `week`.** `DaySchedule` passa `openHours`. No Painel, `loadDashboard` devolve o `hours` que já lê e quem monta o `ShortcutsCard` o repassa em `block`; sem equipe, `block` passa a levar só `week`.
- [ ] **Step 6:** mesmo comando do Step 3 → PASS.
- [ ] **Step 7: e2e** em `tests/e2e/bloqueios.spec.ts`: (a) Vários dias, do dia 5 ao 14 do próximo mês, motivo "Viagem" → abrir o dia 8 mostra "Viagem · dia todo"; Remover os 10 dias → faixa some; Desfazer → volta. (b) Com cliente marcado no dia 6, bloquear → aviso com o nome → "Bloquear e resolver depois" → dia 6 mostra a faixa e o atendimento. (c) Os dois testes de Horário que já existem seguem passando.
- [ ] **Step 8:** `pnpm test:e2e tests/e2e/bloqueios.spec.ts tests/e2e/agenda-refresh.spec.ts --trace off` → PASS.
- [ ] **Step 9: Commit** `feat(blocks): folha com dia todo e vários dias`
