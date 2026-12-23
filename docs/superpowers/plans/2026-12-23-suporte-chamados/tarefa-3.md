# Tarefa 3: Chamados no app

**Files:** Create `src/features/chamados/core.ts`, `actions.ts`, `ui/TicketList.tsx`, `ui/TicketSheet.tsx`, `ui/OpenTicketSheet.tsx`; Modify `src/app/(app)/ajustes/suporte/page.tsx`, `src/features/support/ui/PlatformNotices.tsx`, `src/features/support/ui/SupportThread.tsx` (autor `customer | team | system` no lugar de `salon | admin`), `src/components/nav/menu-data.ts`, `src/lib/errors.ts` (`TICKET_LIMIT`: "Você já abriu muitos chamados hoje. Escreva em um que está aberto."); Test `tests/db/chamados-core.test.ts`, `tests/unit/chamados-ui.test.tsx`, `tests/e2e/chamados.spec.ts`.

**Consumes:** tarefa 1 (`nextStatus`, `canReopen`, `titleFrom`, textos).

**Produces (`core.ts`, dentro de `withTenant`):**
```ts
export type Viewer = { userId: string; role: Role };
export type TicketRow = { number: number; title: string; status: TicketStatus; unread: number; createdAt: Date; resolvedAt: Date | null; confirmedAt: Date | null };
export type TicketMessage = { id: string; author: "customer" | "team" | "system"; body: string; createdAt: Date };
export function visibleTo(v: Viewer): SQL;   // ÚNICO ponto do recorte: owner = true; outros = opened_by = userId
export function listTickets(tx: Tx, v: Viewer): Promise<TicketRow[]>;
export function getTicket(tx: Tx, v: Viewer, number: number): Promise<(TicketRow & { messages: TicketMessage[] }) | null>;
export function unreadTickets(tx: Tx, v: Viewer): Promise<{ count: number; latest: number | null }>;
export function openTicket(tx: Tx, v: Viewer, tenantId: string, body: string): Promise<{ status: "opened"; number: number } | { status: "limit" }>;
export function writeToTicket(tx: Tx, v: Viewer, number: number, body: string, now: Date): Promise<"sent" | "reopened" | "not_found" | "closed" | "rate_limited">;
export function confirmTicket(tx: Tx, v: Viewer, number: number): Promise<boolean>;
export function markTicketRead(tx: Tx, v: Viewer, number: number): Promise<void>;
```
`writeToTicket` num resolvido com `canReopen` reabre e grava. Escritas travam a linha (`select … for update`) antes de `nextStatus`. Mensagem do cliente põe `waiting_since = coalesce(waiting_since, now())`. Limites com `pg_advisory_xact_lock`, como `sendSupportMessage`.
`openTicket` grava `phone`/`phone_key` de `memberships.phone_e164` do login (nunca o comercial) e, junto da mensagem do cliente, uma `system` com `receivedText` e `wa_kind 'received'` (`wa_status 'none'` até a tarefa 8).

**Actions:** `openTicketAction(body)` → `ActionResult<{ number: number }>`, `writeTicketAction(number, body)`, `confirmTicketAction(number)`, `markTicketReadAction(number)`. Validam com `supportBody`; abrir, responder e reabrir chamam `notifyOwner(ownerTicketAlert(…))` sem travar a tela. Resposta em chamado que já tinha `waiting_since` não gera outro aviso.

**Tela** (prancha 2): botão "Abrir chamado" → folha com um campo ("Conte o que aconteceu ou o que você precisa"); "Seus chamados" some sem itens; `resolved` atrás de "Ver resolvidos"; `?chamado=N` abre a folha com `SupportThread`; em `waiting`, "Falta uma resposta sua para a gente seguir."; resolvido reabrível e sem `confirmed_at` mostra "Deu certo" e "Ainda preciso de ajuda" (este abre o campo). Resolvido há mais de 7 dias: só leitura, com "Abrir chamado". `?texto=` da busca abre a folha nova já preenchida. Painel: "Novidade no chamado #N" → `/ajustes/suporte?chamado=N`.

- [ ] Testes de banco: gerente, recepção e profissional não listam nem abrem por número o chamado da dona (`null`); dona vê os da equipe; 6º chamado do dia = `limit`; 11ª mensagem na hora = `rate_limited`; resposta em `waiting` vira `open`; em resolvido de 6 dias reabre, de 8 dias `closed`; resolver e responder em paralelo não perde a mensagem.
- [ ] Testes de tela: lista vazia não aparece; botões do resolvido só até 7 dias e sem confirmação; bolinha de novidade.
- [ ] e2e: abrir chamado, ver o número, responder, fechar e reabrir a folha pelo link.
- [ ] Ver falhar, implementar, ver passar. Conferir em 375, 768 e 1280 px, teclado aberto.
- [ ] Commit: `chamados: abrir e acompanhar no app`.
