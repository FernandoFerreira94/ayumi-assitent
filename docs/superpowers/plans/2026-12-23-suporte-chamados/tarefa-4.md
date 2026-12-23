# Tarefa 4: Chamados no Admin

**Files:** Create `src/features/chamados/admin.ts`, `admin-write.ts`, `admin-actions.ts`, `ui/AdminTickets.tsx`, `ui/AdminTicketSheet.tsx`; Modify `src/app/admin/suporte/page.tsx`, `src/features/admin/ui/AdminShell.tsx`; Test `tests/db/chamados-admin.test.ts`, `tests/unit/chamados-admin-ui.test.tsx`, `tests/e2e/admin.spec.ts`.

**Consumes:** tarefa 1; tabelas da tarefa 2; `SupportThread` com os autores novos (tarefa 3).

**Produces:**
```ts
// admin.ts (requireAdmin em cada função)
export type AdminTab = "voce" | "cliente" | "resolvidos";
export type AdminTicket = { number: number; title: string; status: TicketStatus; reason: TicketReason | null; salonName: string | null; phone: string | null; waitingSince: Date | null; createdAt: Date };
export function listAdminTickets(tab: AdminTab): Promise<AdminTicket[]>;   // voce = open|in_progress, waiting_since asc nulls last; resolvidos limite 50
export function getAdminTicket(number: number): Promise<(AdminTicket & { summary: string; messages: AdminTicketMessage[] }) | null>; // AdminTicketMessage = TicketMessage & { waStatus: WaStatus }
export function countNeedsTeam(): Promise<number>;                         // waiting_since não nulo e não resolvido
// admin-write.ts (sem checagem, para os testes)
export type TeamKind = "reply" | "ask" | "resolve";
export function teamWrite(number: number, kind: TeamKind, userId: string, body: string, now: Date): Promise<{ tenantId: string | null; openedBy: string | null } | null>;
// admin-actions.ts
export function answerTicket(input: { number: number; kind: TeamKind; body: string }): Promise<ActionResult>;
```
`teamWrite`: numa transação com a linha travada, `nextStatus`, grava `team` com `wa_kind = kind`, zera `waiting_since`, `resolved_at` em `resolve` (e limpa `confirmed_at`). `null` se não existe ou a transição não vale.
`answerTicket`: `requireAdmin`, `supportBody`, `logAdminAccess({ action: "ticket_reply" | "ticket_ask" | "ticket_resolve", target: tenantId })`; push com `ticketPush` via `sendToAll(tx, push, payload, only)`, `only` = logins com `role = 'owner'` do salão + `openedBy`.

**Tela** (prancha 3): abas "Precisa de você N", "Com o cliente", "Resolvidos" (`?aba=`); linha com título, `há 3 h`, `#N · salão ou telefone · motivo`; folha por `?chamado=N` com resumo, conversa, um campo e "Resolver e avisar", "Responder", "Pedir informação" (desligados sem texto; o texto fica se a action falhar) e "Abrir no WhatsApp" se houver telefone. `?salao=<id>` antigo (push já entregue) leva ao chamado mais recente do salão. Subtítulo e número do menu usam `countNeedsTeam`.

- [ ] Testes de banco: ordem por espera; `ask` põe `waiting` e zera a espera; `resolve` preenche `resolved_at`; responder resolvido devolve `null`; `only` do push não inclui a colega que não abriu.
- [ ] Testes de tela: três botões desligados sem texto; texto preservado na falha; sem telefone, sem "Abrir no WhatsApp".
- [ ] e2e do Admin: responder e resolver; o salão vê a novidade.
- [ ] Ver falhar, implementar, ver passar. Commit: `chamados: fila e resposta no Admin`.
