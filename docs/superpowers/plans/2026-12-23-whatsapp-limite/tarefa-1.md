# Tarefa 1: regra pura de peso e saldo

**Files:** Create `src/features/billing/wa-balance.ts`, `tests/unit/wa-balance.test.ts`. Modify `src/features/billing/packs.ts`, `tests/unit/billing-packs.test.ts`.

**Interfaces (produz):**

```ts
export type WaKind = "notice" | "marketing";
export const WA_UNITS: Readonly<Record<WaKind, number>>; // { notice: 1, marketing: 10 }
export type MonthUsage = { month: string; used: number; franchise: number }; // month = "2026-12"
export type PaidPack = { id: string; messages: number; paidAt: Date; validUntil: Date };
export type WaBalance = { limit: number; used: number; planLeft: number; packLeft: number; remaining: number };
export function waMonth(at: Date): string; // mês civil de Brasília
export function computeBalance(i: { current: MonthUsage; past: MonthUsage[]; packs: PaidPack[]; now: Date }): WaBalance;
// packs.ts
export function packValidUntil(paidAt: Date): Date; // fim (exclusivo) do mês civil seguinte ao do pagamento
```

`limit` = franquia do mês + o que os pacotes válidos tinham antes do excedente deste mês. `remaining` = `planLeft + packLeft`.

**Algoritmo:** percorrer os meses em ordem (`past` ordenado, depois `current`). O excedente de cada mês, `max(0, used - franchise)`, sai dos pacotes válidos naquele mês (`waMonth(paidAt) <= mês` e `validUntil` depois do início do mês), do que vence antes para o que vence depois; empate por `paidAt`. No fim, contam os pacotes com `validUntil > now`.

- [ ] **Step 1: testes que falham** em `tests/unit/wa-balance.test.ts`:

```ts
const D = (s: string) => new Date(s);
const pack = (id: string, messages: number, paid: string) => ({ id, messages, paidAt: D(paid), validUntil: packValidUntil(D(paid)) });
const cur = (month: string, used: number, franchise = 1200) => ({ month, used, franchise });

it("pesos", () => expect(WA_UNITS).toEqual({ notice: 1, marketing: 10 }));
it("mês é o de Brasília", () => {
  expect(waMonth(D("2027-01-01T02:59:59Z"))).toBe("2026-12");
  expect(waMonth(D("2027-01-01T03:00:00Z"))).toBe("2027-01");
});
it("plano primeiro, depois pacote", () => {
  const b = computeBalance({ current: cur("2026-12", 1500), past: [], packs: [pack("a", 500, "2026-12-10T12:00:00Z")], now: D("2026-12-20T12:00:00Z") });
  expect(b).toEqual({ limit: 1700, used: 1500, planLeft: 0, packLeft: 200, remaining: 200 });
});
it("o que o pacote cobriu em dezembro não volta em janeiro, e o do plano não acumula", () => {
  const b = computeBalance({ current: cur("2027-01", 100), past: [cur("2026-12", 1500)], packs: [pack("a", 500, "2026-12-10T12:00:00Z")], now: D("2027-01-05T12:00:00Z") });
  expect(b).toEqual({ limit: 1400, used: 100, planLeft: 1100, packLeft: 200, remaining: 1300 });
});
it("gasta antes o pacote que vence antes", () => {
  // janeiro excede 300: sai do pacote de dezembro; em fevereiro o de janeiro está inteiro
  const packs = [pack("b", 1000, "2027-01-02T12:00:00Z"), pack("a", 500, "2026-12-10T12:00:00Z")];
  const b = computeBalance({ current: cur("2027-02", 0), past: [cur("2027-01", 1500)], packs, now: D("2027-02-03T12:00:00Z") });
  expect(b.packLeft).toBe(1000);
});
it("pacote de janeiro não paga o excedente de dezembro", () => {
  const b = computeBalance({ current: cur("2027-01", 0), past: [cur("2026-12", 1500)], packs: [pack("b", 500, "2027-01-02T12:00:00Z")], now: D("2027-01-03T12:00:00Z") });
  expect(b.packLeft).toBe(500);
});
it("pacote vencido não conta e o saldo nunca fica negativo", () => {
  const b = computeBalance({ current: cur("2027-02", 1300), past: [], packs: [pack("a", 500, "2026-12-10T12:00:00Z")], now: D("2027-02-01T12:00:00Z") });
  expect(b).toMatchObject({ planLeft: 0, packLeft: 0, remaining: 0 });
});
```

Em `billing-packs.test.ts`, trocar o teste de validade: `packValidUntil(D("2026-12-31T23:30:00Z"))` é `2027-02-01T03:00:00.000Z`, e `packValidUntil(D("2027-01-01T02:30:00Z"))` também (ainda é dezembro em Brasília).

- [ ] **Step 2:** `pnpm vitest run tests/unit/wa-balance.test.ts tests/unit/billing-packs.test.ts`, esperado FAIL.
- [ ] **Step 3:** implementar. Remover de `packs.ts` `remainingMessages` e `activePackMessages` com seus testes: ninguém usa e `computeBalance` os substitui. `wa-balance.ts` é puro (sem `server-only`), porque a tela vai ler os pesos.
- [ ] **Step 4:** mesmos testes, PASS.
- [ ] **Step 5:** commit `feat(billing): regra do saldo único de mensagens`.
