# Tarefa 6: Divulgação no saldo único e fichas

**Files:** Modify `src/features/broadcasts/store.ts`, `rules.ts`, `send.ts`, `actions.ts`, `tests/db/broadcasts.test.ts`, `tests/unit/broadcasts-rules.test.ts`, `docs/modulos/assinatura.md`, a ficha de WhatsApp em `docs/modulos/`, `docs/decisoes/README.md`.

**Interfaces**
- Consome: `loadWaBalance` (tarefa 4), `WA_UNITS` (tarefa 1), `paidByBubbly`, `sendPromo` (tarefa 5).
- Produz:

```ts
export function quotaView(limit: number, used: number, count: number, unitsEach = 1): QuotaView; // count = clientes; fits = count * unitsEach <= remaining
export async function broadcastQuota(tx: Tx, tenantId: string, now: Date): Promise<{ limit: number; used: number; unitsEach: number }>;
export async function previewBroadcast(tx: Tx, tenantId: string, now?: Date): Promise<Preview>;
```

**Regras**
- Salão `gupshup`: limite, uso e peso 10 vêm do saldo único (`limit` e `used` de `WaBalance`). Outros provedores: exatamente a conta atual (400 por profissional ativa, `usedThisMonth`, peso 1).
- `send.ts` envia com `port.sendPromo ?? port.sendText`. A sobra por rodada é `floor(restante / unitsEach)`. Se o saldo acabar no meio, o resto fica `pending` e a divulgação continua `sending`.

- [ ] **Step 1: testes que falham.**
  - Unit: `quotaView(1200, 500, 70, 10).fits` é `true` e com 71 é `false`.
  - DB, salão `gupshup` com `empresa_2_3`: 1.180 usadas e 3 clientes = `over_quota`; 1.180 usadas e 2 clientes = cria; saldo que cai para 10 entre a criação e o envio manda uma e a outra continua `pending`.
  - Nos testes atuais só muda a assinatura de `previewBroadcast`; as expectativas ficam iguais.
- [ ] **Step 2:** rodar, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** nas fichas, descrever o saldo único, `wa_usage` e a ordem de consumo; em `docs/decisoes/README.md`, trocar a linha do `BILLING_ENFORCE`: o limite vale só para o WhatsApp pago pela Bubbly.
- [ ] **Step 6:** `pnpm typecheck`, `pnpm lint` e `pnpm test`, tudo verde. `graphify update .`.
- [ ] **Step 7:** commit `feat(broadcasts): divulgação confere o saldo único`.
