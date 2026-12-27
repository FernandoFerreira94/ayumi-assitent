# Task 2: Montar a lista

**Files:**
- Create: `src/features/recent-actions/rules.ts`, `src/features/recent-actions/store.ts`
- Test: `tests/unit/recent-actions.test.ts`, `tests/db/recent-actions.test.ts`

**Interfaces**
- Consumes: `EventRow`, `EventKind`, `slotText` (`appointment-history/text`); `Actor`, `canAs` (`team/permissions`); `AUTO_DONE_REASON` (`wallet/core`); `statusLabel`; `METHOD_LABEL`.
- Produces:

```ts
// rules.ts
export const UNDO_WINDOW_MS = 24 * 3_600_000;
export const LIST_DAYS = 7;
export const LIST_MAX = 30;
export const PILL_MS = 5 * 60_000;
export type BlockReason = "busy" | "changed" | "expired" | "answered" | "batch" | "corrected";
export const REASON_TEXT: Record<BlockReason, string>; // busy "Horário já ocupado", changed "Mudou de novo depois", expired "Mais de 24 h", answered "Pedido já respondido", batch "Vários de uma vez", corrected "Pagamento corrigido"

export type PaymentRow = { id: string; appointmentId: string; amountCents: number; method: PaymentMethod | null; createdAt: Date; reversed: boolean; corrected: boolean };
export type ApptState = {
  id: string; clientId: string; clientName: string; hasPhone: boolean;
  serviceId: string; serviceName: string; professionalId: string | null;
  startsAt: Date; endsAt: Date; status: Status; lastEventId: number;
  /** Última mensagem enviada ao cliente sobre este horário */
  lastToldAt: Date | null;
};
export type RawAction = { id: string; at: Date; appointmentId: string; events: EventRow[]; payment: PaymentRow | null };
export type Span = { start: Date; end: Date; professionalId: string | null; appointmentId?: string };

export function groupActions(events: readonly EventRow[], payments: readonly PaymentRow[]): RawAction[]; // mais nova primeiro
export function returnSpan(a: RawAction, s: ApptState): Span | null; // horário para onde voltaria; null se não muda de lugar
export function blockReason(a: RawAction, s: ApptState, busy: readonly Span[], now: Date): BlockReason | null;
export function asksNotice(a: RawAction, s: ApptState, now: Date): boolean;
export function actionTitle(a: RawAction, s: ApptState): { title: string; detail: string };

export type RecentAction = {
  id: string; at: string; title: string; detail: string; slot: string;
  icon: IconName; tone: "plain" | "ok" | "fail";
  blocked: string | null;      // texto pronto do motivo
  asks: boolean; cancels: boolean; // cancels: desfazer cancela o horário (biometria)
  /** null na linha "vários de uma vez" */
  appointment: { id: string; clientId: string; clientName: string; hasPhone: boolean; serviceId: string; serviceName: string; date: string; start: string; minutes: number; status: Status; statusText: string; statusTone: StatusTone; dueCents: number } | null;
};
// store.ts
export async function loadRecentActions(tx: Tx, me: Actor & { userId: string }, now: Date, limit?: number): Promise<RecentAction[]>;
export async function findRawAction(tx: Tx, me: Actor & { userId: string }, id: string): Promise<{ action: RawAction; state: ApptState } | null>;
export async function busySpans(tx: Tx, targets: readonly Span[]): Promise<Span[]>;
```

Regras que os testes fixam:
- `groupActions`: eventos do mesmo horário e `createdAt` viram uma ação; pagamento do mesmo horário e `createdAt` entra nela e o id é `p:`. Duas ou mais ações com o mesmo `createdAt`, o mesmo último `kind` e horários diferentes viram uma só, `batch`.
- `blockReason`, nesta ordem: `batch`; `approved` ou `refused` → `answered`; pagamento `corrected` → `corrected`; passou de `UNDO_WINDOW_MS` → `expired`; pagamento `reversed`, último evento da ação ≠ `lastEventId`, ou início, profissional ou status atuais ≠ `to*` do último evento → `changed`; `returnSpan` encosta em `busy` da mesma profissional (ou `null` = salão todo), sem contar o próprio horário → `busy`. Pagamento sem evento na ação: só olha `reversed` e se o status é `cancelled`/`no_show` (→ `changed`).
- `asksNotice`: ação com `created`, `moved` ou `cancelled`, `startsAt > now`, `hasPhone` e `lastToldAt >= at`.
- Títulos: "Marcou Ana Souza", "Mudou Bruna Lima" (detalhe "De 10h para 15h", com o dia se mudou), "Passou Bruna Lima" (detalhe "De Ana para Bia"), "Confirmou", "Cancelou", "Concluiu", "Marcou falta de", "Reabriu" (`reopened` e `resumed`), "Aprovou", "Recusou", "Recebeu de Carla Dias" (detalhe "R$ 120,00 no Pix"), e no lote "Concluiu 6 atendimentos" / "Marcou 8 horários". `actionTitle` recebe os nomes das profissionais pelo mesmo `Map` de `professionalNames`: acrescente `names: ReadonlyMap<string, string>` como terceiro parâmetro.

- [ ] **Step 1: testes unitários que falham**, um `it` por regra acima. Os que não podem faltar:

```ts
it("sinal que confirmou o horário é uma ação só", () => {
  const [a, ...rest] = groupActions([ev({ id: 7, kind: "confirmed", createdAt: T0 })], [pay({ id: "L1", createdAt: T0 })]);
  expect(rest).toEqual([]);
  expect(a.id).toBe("p:L1");
});
it("alguém mexeu depois", () => expect(blockReason(moved, { ...state, lastEventId: 99 }, [], now)).toBe("changed"));
it("status mudou sem registro (pediu para remarcar)", () => expect(blockReason(created, { ...state, status: "reschedule_requested" }, [], now)).toBe("changed"));
it("24 h em ponto ainda vale; 1 ms depois não", () => { /* now = at + UNDO_WINDOW_MS → null; + 1 → "expired" */ });
it("bloqueio do salão todo ocupa", () => expect(blockReason(cancelled, stCancelled, [{ start, end, professionalId: null }], now)).toBe("busy"));
it("encostar no fim do outro não é ocupado", () => { /* busy termina no início → null */ });
```

- [ ] **Step 2:** `pnpm test tests/unit/recent-actions.test.ts` → FAIL. **Step 3:** `rules.ts`. **Step 4:** PASS.
- [ ] **Step 5: testes de banco que falham** (monte salão, serviço, cliente e duas profissionais como em `appointment-events.test.ts`; autoras `u-carla` e `u-bia`):
  - só vem o que `me.userId` fez; o que a Bia, o link e o sistema fizeram fica de fora;
  - papel `professional` da Ana não vê ação da própria Ana num horário que passou para a Bia;
  - "Recebido ao concluir", linha com `external_id` e linha de anulação não aparecem; anulado aparece como `Mudou de novo depois`;
  - trocar a forma do pagamento (`setPayment` de Pix para dinheiro) → `Pagamento corrigido`;
  - cancelado com outro cliente no lugar, e cancelado com bloqueio por cima → `Horário já ocupado`;
  - outro salão não vê nada; `limit: 1` devolve a mais nova.
- [ ] **Step 6:** `store.ts`. No máximo 4 consultas, sem consulta por linha: eventos (autor staff = eu, últimos `LIST_DAYS`, `LIST_MAX * 3`), pagamentos (`kind = 'payment'`, `amount_cents > 0`, `created_by` = eu, `external_id is null`, `reason is distinct from AUTO_DONE_REASON`), estado dos horários (com `max(event.id)` e última `messages` `direction = 'out'`, `kind <> 'promo'` do `appointment_id`) e `busySpans` de todos os alvos juntos (horários que não são `cancelled`/`no_show`, até `blocked_until`, e `blocks`). `corrected` = existe linha com `reverses_id` no mesmo horário e `created_at`. Permissão: `canAs(me, "agenda.edit", professionalId)`; pagamento, `"payment.register"`.
- [ ] **Step 7:** `pnpm test tests/unit/recent-actions.test.ts tests/db/recent-actions.test.ts && pnpm typecheck` → PASS. Commit `feat(ultimas-acoes): lista do que a pessoa fez`.
