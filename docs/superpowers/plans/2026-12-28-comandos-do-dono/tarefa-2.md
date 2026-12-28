# Tarefa 2: dias grátis e reserva

**Files:**
- Create: `src/features/billing/trial-grant.ts`, `src/features/comandos-dono/leads.ts`
- Modify: `src/features/salon/actions.ts` (`saveOnboardingSalon`, `saveSalon`)
- Test: `tests/unit/trial-grant.test.ts`, `tests/db/trial-grant.test.ts`

**Interfaces, Produces:**
- `extendedEnd(currentEnd: Date, days: number, now: Date): Date` = o maior entre `currentEnd` e `now`, mais os dias
- `reservedEnd(currentEnd: Date, createdAt: Date, days: number): Date` = o maior entre `currentEnd` e `createdAt` mais os dias
- `type GrantRefusal = "not_found" | "closed" | "subscribed" | "test_account"`
- `canGrantTrial(db, tenantId: string, now: Date): Promise<{ ok: true; currentEnd: Date; createdAt: Date } | { ok: false; reason: GrantRefusal }>`
- `setTrialEnd(tx, tenantId: string, compute: (t: { currentEnd: Date; createdAt: Date }) => Date, now: Date): Promise<{ ok: true; endsAt: Date } | { ok: false; reason: GrantRefusal }>` (trava a linha e refaz a checagem)
- `type LeadInput = { name: string; phone: string | null; email: string | null; note: string | null }`
- `upsertLead(tx, lead: LeadInput): Promise<{ id: string; tenantId: string | null } | "conflict">`
- `reserveGrant(tx, leadId: string, days: number, now: Date): Promise<void>`
- `findLeads(term: string): Promise<LeadRow[]>` (até 5, por nome, telefone ou e-mail)
- `applyReservedGrant(tenantId: string, now?: Date): Promise<boolean>` (nunca lança)

- [ ] **1. Testes que falham**
```ts
const now = new Date("2026-12-28T15:00:00Z"), end = new Date("2027-01-08T02:59:59.999Z");
expect(extendedEnd(end, 30, now)).toEqual(new Date("2027-02-07T02:59:59.999Z"));
expect(extendedEnd(new Date("2026-12-01T00:00:00Z"), 30, now)).toEqual(new Date("2027-01-27T15:00:00Z"));
expect(reservedEnd(end, now, 30)).toEqual(new Date("2027-01-27T15:00:00Z"));
expect(reservedEnd(end, now, 7)).toEqual(end); // nunca encurta
```
Banco:
  - "teste vencido em só consulta volta": `read_only_since`, `purge_at`, `purge_warned_at`, `trial_warned_at`, `trial_last_day_at` nulos e fim novo.
  - "recusa": assinatura `active`, `past_due`, `canceled` e `pending` recente dão `subscribed`; `closed_at` dá `closed`; `billing_test` dá `test_account`; nada muda na linha.
  - "aplica no primeiro acesso": por telefone do estabelecimento, por telefone da dona (sem o nono dígito) e por e-mail confirmado. E-mail não confirmado não aplica.
  - "uma vez": segunda chamada, e outra conta com o mesmo telefone, devolvem `false`.
  - "upsert": o mesmo telefone atualiza nome e observação e não apaga e-mail salvo; telefone de um contato com e-mail de outro devolve `"conflict"`.
- [ ] **2.** `pnpm vitest run tests/unit/trial-grant.test.ts tests/db/trial-grant.test.ts`: FAIL.
- [ ] **3. Implementar.** `applyReservedGrant` busca contatos com `grant_days` e sem `grant_applied_at`, compara por `phoneKey` com `55` e, numa transação, marca `grant_applied_at` e `tenant_id` com `update ... where grant_applied_at is null returning` antes de mexer no teste; recusa desfaz a transação. Nas duas actions, chamar em `after()` quando o telefone foi salvo e a pessoa é a dona.
- [ ] **4.** Mesmo comando mais `tests/db/billing-closure-run.test.ts`: PASS. Commit `feat(teste): dias grátis reservados para o cadastro`.
