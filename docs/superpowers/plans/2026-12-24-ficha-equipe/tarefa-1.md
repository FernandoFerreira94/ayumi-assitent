# Tarefa 1: Regras de exibição

**Files:**
- Modify: `src/features/team/overview.ts`
- Test: `tests/unit/team-overview.test.ts`

**Interfaces (Produces):**
- `hasTrend(months: number[]): boolean`: 2 ou mais meses com movimento.
- `showMonth(done: number, money: RowMoney | null): boolean`: há atendimento ou valor diferente de zero.
- `teamLine(o: { position: number | null; average: number; activeCount: number }): string | null`
- `hoursLine(week: Day[]): string` (`Day` de `@/features/hours/slots`)
- `nowLabel` com `today: 0` e sem `freeAt` devolve "Sem horários hoje", na versão longa e na curta.

- [ ] **Passo 1: escrever os testes que falham**

```ts
it("sem nada hoje, diz por extenso", () => {
  expect(nowLabel({ kind: "free", today: 0, freeAt: null })).toBe("Sem horários hoje");
  expect(nowLabel({ kind: "free", today: 0, freeAt: null }, true)).toBe("Sem horários hoje");
});
it("barras só com 2 meses de movimento", () => {
  expect(hasTrend([0, 0, 0, 0, 0, 1])).toBe(false);
  expect(hasTrend([0, 0, 0, 0, 3, 0])).toBe(false);
  expect(hasTrend([0, 0, 0, 0, 3, 1])).toBe(true);
});
it("cartão do mês some sem atendimento e sem valor", () => {
  expect(showMonth(0, null)).toBe(false);
  expect(showMonth(0, { kind: "received", cents: 0 })).toBe(false);
  expect(showMonth(0, { kind: "receive", cents: 80000 })).toBe(true); // aluguel a receber
  expect(showMonth(1, null)).toBe(true); // gerente
});
it("colocação e média só com 2 ou mais pessoas ativas", () => {
  expect(teamLine({ position: 2, average: 33, activeCount: 3 })).toBe("2º da equipe · média de 33 atendimentos");
  expect(teamLine({ position: null, average: 1, activeCount: 2 })).toBe("Média da equipe: 1 atendimento");
  expect(teamLine({ position: null, average: 5, activeCount: 1 })).toBeNull();
});
it("horários: dias e faixa quando é igual todo dia", () => {
  const d = { opens: "09:00", closes: "18:00", breakStart: null, breakEnd: null };
  expect(hoursLine([null, d, d, d, d, d, null])).toBe("Seg a Sex · 09:00 às 18:00");
  expect(hoursLine([null, d, d, d, d, { ...d, closes: "20:00" }, null])).toBe("Seg a Sex");
  expect(hoursLine(Array(7).fill(null))).toBe("Fechado a semana toda");
});
```

Confira o formato de `Day` em `hours/slots.ts` e ajuste só o objeto `d` do teste, se os nomes da pausa forem outros.

- [ ] **Passo 2:** `pnpm vitest run tests/unit/team-overview.test.ts`. Esperado: falha por funções que não existem.
- [ ] **Passo 3: implementar em `overview.ts`.** `hoursLine` usa `hoursSummary` de `@/features/settings/sections` para os dias. Se esse import trouxer código de servidor ou ciclo, mova `hoursSummary` para `hours/slots.ts` e reexporte em `sections.ts`.
- [ ] **Passo 4:** rode de novo o mesmo arquivo. Esperado: tudo passa.
- [ ] **Passo 5:** `git add src/features tests/unit/team-overview.test.ts && git commit -m "feat(equipe): regras de exibição da ficha"`
