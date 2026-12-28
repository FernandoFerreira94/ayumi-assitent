# Tarefa 3: Gravação reaproveitada do link

**Files**
- Create: `src/features/public-booking/{book-core.ts,change-core.ts}`, `src/features/agenda-ia/{act.ts,proposal.ts}`
- Modify: `src/features/public-booking/{book.ts,change.ts,home.ts,holds.ts}`, `src/features/loose-requests/core.ts`, `src/features/appointments/core.ts` e `src/features/messaging/inbound.ts` (zerar `ai_request_at` onde hoje se zera `link_request_at`)
- Test: `tests/db/agenda-ia-act.test.ts`; continuam verdes sem edição `public-book`, `public-pay`, `public-pix`, `public-change`, `public-holds`

**Produces**
```ts
// book-core.ts: o miolo de bookPublic depois de identificar o cliente (serviço, sinal, horário, insert, reserva)
bookInCore(tx, tenantId, i: { clientId: string; serviceIds: string[]; professionalId?: string; date: string; time: string;
  pay: PublicPay | "auto"; via: "public" | "ai"; needsOk: boolean }, now): Promise<Booked>;
type Booked = { id: string; status: "confirmed" | "pending_confirmation"; payUrl: string | null; pix: PixCharge | null };
// change-core.ts: recebe a linha já achada e travada
moveInCore(tx, tenantId, row: NextRow, to: { date: string; time: string }, now): Promise<ActionResult<{ startsAt: Date; confirmed: boolean }>>;
requestInCore(tx, row: NextRow, pref: { date: string; time: string } | null, via: "public" | "ai", now): Promise<boolean>;
// home.ts
findUpcoming(tx, tenantId, clientId, now, limit?: number): Promise<NextRow[]>; // findNext passa a usar com limit 1
// proposal.ts
type Proposal =
  | { kind: "book"; serviceIds: string[]; professionalId: string; date: string; time: string; priceCents: number; name?: string }
  | { kind: "move"; appointmentId: string; from: string; date: string; time: string }
  | { kind: "cancel"; appointmentId: string; from: string };
proposalText(p, names, now): string; // sempre termina com "Posso confirmar?"
// act.ts
checkProposal(tx, tenantId, who: { clientId: string | null }, p, levels, now): Promise<ActionResult<null>>;
runProposal(tenantId, conversationId, now, deps, opts?: { dryRun?: boolean }): Promise<Outcome>;
type Outcome =
  | { kind: "booked" | "awaiting" | "moved" | "requested" | "cancelled"; appointmentId: string }
  | { kind: "payment"; appointmentId: string; payUrl: string | null; pix: PixCharge | null }
  | { kind: "taken" | "expired" | "closed" | "handoff" | "none" };
```

**Decisões**
- Extração sem mudar o comportamento do link: `book.ts` e `change.ts` ficam com aparelho, limites do link e avisos.
- `runProposal`, numa transação com `lockTenant` e autor `AI`: gasta a proposta (`UPDATE ... SET proposal = NULL WHERE proposal IS NOT NULL AND proposal_at > now - 30 min RETURNING`), relê níveis e prazo, confere e grava. Quem não ganha o UPDATE devolve `none`.
- `pay: "auto"`: sinal quando `asksDeposit`; senão, `local`. Vários serviços: sinal se algum pedir, sobre a soma. Sem meio de receber: `handoff`.
- Prazo por `clientActions({ ...facts, needsOk: level === "ask" }, now)`. Cancelar `auto` só com `reschedule === "now"` e `paidCents === 0`, por `setStatus(..., "cancelled", now, null, false)`; senão, `requestInCore`.
- Preço mudou desde a proposta: devolve `expired`, para propor de novo.
- Quem não é cliente vira cliente aqui, com o nome da proposta, e as `ai_guest_messages` passam para `messages`.
- Reserva vencida com `booked_via = 'ai'`: além do aviso atual, manda ao cliente o texto "Sinal vencido" da spec depois do commit.
- `dryRun` roda tudo e desfaz a transação antes de qualquer envio.

- [ ] **1. Testes (falham):**
  - "sim" grava uma vez, com `booked_via = 'ai'` e evento de autor `ai`; dois `runProposal` ao mesmo tempo resultam em 1 agendamento e 1 `none`
  - horário tomado depois da proposta: `taken`, nada gravado; proposta de 31 min: `expired`; preço alterado: `expired`
  - Agendar em `ask`: `awaiting_owner` verdadeiro e nenhuma confirmação enviada
  - sinal Mercado Pago segura 30 min e devolve link; Pix segura até 2 h e devolve código; sem meio: `handoff`
  - remarcar dentro do prazo move; fora do prazo vira pedido com `ai_request_at`; mantém preço, duração e profissional
  - cancelar em `auto` com valor pago vira pedido; `off` devolve `handoff` e não muda nada
  - horário de outro cliente ou de outra conta na proposta: `closed`
  - `dryRun` não deixa linha nova em `appointments`, `clients`, `messages` nem `payments_online`
- [ ] **2. Extrair** os núcleos e rodar os cinco testes do link. Esperado: PASS sem editar teste.
- [ ] **3. Implementar** `proposal.ts` e `act.ts`; rodar `tests/db/agenda-ia-act.test.ts`. Esperado: PASS.
- [ ] **4. Commits:** `Link público: núcleo de agendar e remarcar separado` e `Agenda automática: gravação`
