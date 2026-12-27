# Task 3: Desfazer e refazer

**Files:**
- Create: `src/features/recent-actions/undo.ts`, `src/features/recent-actions/actions.ts`, `src/features/appointments/notify-reschedule.ts`
- Modify: `src/features/wallet/core.ts`, `src/features/appointments/actions.ts` (passa a importar `notifyReschedule`), `src/lib/errors.ts`, `tests/unit/change-author-sites.test.ts` (`"features/recent-actions/undo": ["undoAction"]` em `WRITES`)
- Test: `tests/db/recent-undo.test.ts`

**Interfaces**
- Consumes: `findRawAction`, `busySpans`, `blockReason`, `returnSpan`, `asksNotice` (Task 2); `setStatus`, `moveAppointment`, `setPayment`, `afterPaymentChange`; `appointmentPaidCents`; `overlapsBlock`; `syncAppointmentSafe`; `sendBookingMessage`.
- Produces:

```ts
// wallet/core.ts
/** Anula um único pagamento. false se ele já não valia. */
export async function reversePayment(tx: Tx, ledgerId: string, createdBy: string | null): Promise<boolean>;
// appointments/notify-reschedule.ts  (mesma função de hoje, sem "use server": exportada de actions.ts viraria endpoint que aceita tenantId)
export async function notifyReschedule(tenantId: string, id: string, confirmedAt?: Date): Promise<RescheduleNoticeResult>;
// undo.ts
export type Undone = { appointmentId: string; redoId: string | null; message: string; send: "moved" | "booking" | null };
export async function undoAction(tx: Tx, me: Actor & { tenantId: string; userId: string }, id: string, notifyClient: boolean, now?: Date): Promise<ActionResult<Undone>>;
// actions.ts
export async function loadRecent(): Promise<ActionResult<{ items: RecentAction[]; readOnly: boolean }>>;
export async function undoRecent(id: string, notifyClient?: boolean): Promise<ActionResult<{ redoId: string | null; message: string; sync: SyncResult; notice: RescheduleNoticeResult | null }>>;
```

Erros novos em `errors.ts`: `UNDO_STALE` "Esse horário mudou depois. Confira antes de desfazer." e `UNDO_EXPIRED` "Só dá para desfazer em até 24 horas."

**`undoAction`, na ordem:**
1. Trava o salão (`lockTenant`, de `@/features/blocks/core`) antes de ler; é o que faz o segundo toque ver o resultado do primeiro.
2. `findRawAction`; nada → `NOT_FOUND`. Sem permissão hoje → `FORBIDDEN`.
3. `blockReason` com dados de agora: `busy` → `SLOT_TAKEN`, `expired` → `UNDO_EXPIRED`, o resto → `UNDO_STALE`.
4. `told = lastToldAt >= at`. `notifyClient` só vale se `asksNotice`.
5. Executa pelo que a ação tem:

| Ação | Faz |
|---|---|
| pagamento | `reversePayment`; limpa `paidAt`, `paymentMethod` e `paidBy`; `afterPaymentChange(tx, id, false, false)`; se há `confirmed` na ação, `setStatus(fromStatus)`. `redoId = "r:<ledgerId>"` |
| `created` | `setStatus("cancelled", …, notifyClient e tenants.cancelNotice)` |
| `moved` ou `professional_changed` | `moveAppointment` para o `from*` do primeiro evento, fim = início antigo + duração atual, aviso `now` se `notifyClient`, senão `skip`; depois, se `!told` e a situação antiga era `confirmed` ou `done`, `setStatus` para ela. `send = "moved"` se avisa |
| `cancelled` | `setStatus(fromStatus)`. `send = "booking"` se avisa |
| `confirmed`, `done`, `no_show`, `resumed`, `reopened` | `setStatus(fromStatus)` |

6. `redoId` = `e:<maior event id do horário>` depois da mudança. `id` começando com `r:`: exige que a linha original seja minha, tenha sido anulada por mim há até 24 h e o horário aceite pagamento; grava com `setPayment({ method, payee, amountCents: appointmentPaidCents + valor })` e devolve `redoId = "p:<nova linha>"`.
7. `message`: "Agendamento de Ana cancelado", "Bruna voltou para 10h", "Paula voltou para a agenda", "Confirmação de Ana desfeita", "Atendimento de Júlia reaberto", "Falta de Júlia desfeita", "Pagamento de Carla anulado", "Pagamento de Carla refeito"; `resumed` e `reopened`: "Júlia voltou para Concluído" com o texto de `statusLabel`.

Qualquer `fail` depois da primeira escrita precisa desfazer tudo: use uma exceção `Rollback`, como em `updateStatuses`.

`undoRecent`: `writableOrReadOnly` (só consulta → `ACCOUNT_READ_ONLY`), zod `^(e:\d+|[pr]:<uuid>)$`, `withTenant(…, staffAuthor(me))`, `revalidatePath` de `/agenda`, `/agendamentos`, `/calendario`, `/pendencias`, `/financeiro`, `/clientes`, depois `syncAppointmentSafe`; `send` "moved" → `notifyReschedule`, "booking" → `sendBookingMessage`. `writableOrReadOnly` vem de `@/lib/writable`.

- [ ] **Step 1: testes que falham** (`recent-undo.test.ts`, banco real):
  - cada linha da tabela, conferindo status, início, profissional e extrato;
  - `created` com `notifyClient: false` → `cancel_notice_at` nulo; com `true` e mensagem já enviada → preenchido; com `true` sem mensagem enviada → nulo;
  - `moved` de um confirmado: sem mensagem volta `confirmed`; com mensagem enviada fica `pending_confirmation`;
  - sinal que confirmou: desfazer deixa `pending_confirmation` e pago 0; `redoId` refaz com o mesmo valor e forma;
  - dois pagamentos no horário (sinal e resto): desfazer o segundo mantém o sinal valendo;
  - concluído com pagamento automático e produto usado: reabre, anula o automático e devolve o estoque;
  - `Promise.all([undoAction(id), undoAction(id)])` em duas transações: uma `ok`, outra `UNDO_STALE`, e só um evento novo;
  - bloqueio por cima do horário antigo → `SLOT_TAKEN` e nada muda;
  - `professional` sem acesso hoje → `FORBIDDEN`; ação de outra pessoa → `NOT_FOUND`; 24 h + 1 s → `UNDO_EXPIRED`;
  - `redoId` de `created` volta o horário com a situação de antes.
- [ ] **Step 2:** `pnpm test tests/db/recent-undo.test.ts` → FAIL. **Step 3:** implementa. **Step 4:** PASS.
- [ ] **Step 5:** `pnpm test tests/db/reschedule-notice.test.ts tests/db/appointment-events.test.ts tests/unit/change-author-sites.test.ts && pnpm typecheck && pnpm lint` → PASS.
- [ ] **Step 6:** commits separados: `refactor(agenda): notifyReschedule fora das actions` e `feat(ultimas-acoes): desfazer e refazer`.
