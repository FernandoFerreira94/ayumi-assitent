# Tarefa 4: reserva, acerto e devolução

**Files:** Create `src/features/messaging/usage.ts`, `tests/db/wa-usage.test.ts`. Modify `src/features/messaging/delivery.ts`.

**Interfaces**
- Consome: `computeBalance`, `waMonth`, `WA_UNITS` (tarefa 1), `waUsage` (tarefa 2), `loadAllowance` (tarefa 3).
- Produz:

```ts
export type Reservation = { ok: true; id: string } | { ok: false; reason: "no_balance" | "paused" };
export async function loadWaBalance(tenantId: string, now: Date): Promise<{ allowance: WaAllowance; balance: WaBalance }>;
export async function reserveUsage(tenantId: string, kind: WaKind, now: Date): Promise<Reservation>;
export async function settleUsage(id: string, r: { status: "sent"; externalId: string | null } | { status: "released" }): Promise<void>;
export async function releaseFailed(tenantId: string, externalId: string): Promise<void>;
```

**Regras**
- `reserveUsage` roda em transação própria com `getDb()` (dono do banco): `set local lock_timeout = '3s'`, a trava consultiva do README, saldo e `insert` como `reserved`, com `units`, `franchise` e `created_at = now`. Nunca travar `tenants`. O direito é lido antes da transação.
- Uso do mês = soma de `units` com status `reserved` ou `sent`, agrupada pelo mês de Brasília. Buscar os meses desde o do primeiro pacote pago; `franchise` do mês passado = valor da última linha dele.
- Pacotes: só `approved` com `paid_at` e `valid_until`.
- Direito negado: `loadWaBalance` devolve tudo zerado, exceto `used`; `reserveUsage` devolve `paused`.
- `releaseFailed` muda só linha `sent` para `released`. `applyDeliveries` a chama quando `delivery === "failed"` e o resultado final não é `kept`: falha depois de "entregue" não devolve, e aviso repetido não muda nada.

- [ ] **Step 1: testes que falham** (Postgres real; salão Empresa com assinatura `empresa_2_3` ativa):
  - com 1.199 usadas, dois `reserveUsage("notice")` em `Promise.all`: um `ok` e um `no_balance`;
  - com 1.191 usadas, `marketing` é recusado e `notice` passa; com 1.190, `marketing` passa e grava `units = 10`;
  - dentro de `withTenant` que já inseriu em `messages`, `reserveUsage` termina em menos de 2 s;
  - `released` devolve o saldo; `reserved` sem acerto continua contando;
  - pacote de 500 pago em dezembro, 1.500 usadas em dezembro e subida para `empresa_4_6` em janeiro: `packLeft` = 200 (a franquia gravada protege);
  - pacote `refunded` ou `pending` não conta;
  - `past_due`: `paused`, sem linha nova;
  - `applyDeliveries` com `failed`: vira `released`; repetido, continua igual; `failed` depois de `delivered`, continua `sent`;
  - uso do salão A não afeta o B.
- [ ] **Step 2:** rodar, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar com os testes que já cobrem `applyDeliveries`, PASS.
- [ ] **Step 5:** commit `feat(messaging): reserva e acerto do saldo de mensagens`.
