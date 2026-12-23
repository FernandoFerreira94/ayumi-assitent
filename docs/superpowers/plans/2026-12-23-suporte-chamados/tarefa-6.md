# Tarefa 6: Chamados pelo WhatsApp (banco)

**Files:** Create `src/features/chamados/whatsapp.ts`; Modify `src/features/suporte-ia/store.ts` (`setContactTenant`, `linkContactByEmail`); Test `tests/db/chamados-whatsapp.test.ts`.

**Consumes:** `joinTarget`, `nextStatus`, `canReopen`, `titleFrom` (tarefa 1); `phoneKey` de `suporte-ia/identify.ts`.

**Produces:**
```ts
export type PhoneTicket = TicketRef & { canReopen: boolean };
export type OpenInput = { phone: string; tenantId: string | null; reason: TicketReason; title: string | null; summary: string; hinted: number | null; text: string; externalId: string };
export type TicketPort = {
  forPhone(phone: string, now: Date): Promise<PhoneTicket[]>;             // não resolvidos + resolvidos ≤ 7 dias, até 5, recentes primeiro
  open(input: OpenInput, now: Date): Promise<{ number: number; title: string; joined: boolean }>;
  update(phone: string, number: number, action: "responder" | "confirmar" | "reabrir", m: { text: string; externalId: string }, now: Date): Promise<"ok" | "nao_encontrado" | "nao_permitido">;
  answerWaiting(phone: string, m: { text: string; externalId: string }, now: Date): Promise<number | null>; // chamado `waiting` perguntado por último
  ownerSpoke(phone: string, m: { text: string; externalId: string }, now: Date): Promise<void>;             // só com exatamente 1 não resolvido
};
export function dbTicketPort(): TicketPort;
export function linkPhoneTickets(tx: DbOrTx, phone: string, tenantId: string): Promise<void>;
```
- `open`: trava por telefone (`pg_advisory_xact_lock`). `externalId` já gravado devolve o mesmo chamado. Mais de 5 novos no dia: entra no mais recente. Texto = mensagens `in` de `bolha_messages` do telefone nos últimos 30 min (até 5, em ordem, unidas por `\n`, cortadas em 2000 mantendo o fim); se vazio, `text`. `opened_by` = login do salão com esse telefone em `memberships`, se for um só.
- `responder` num resolvido reabrível = `reabrir`. `confirmar` só em resolvido.
- `ownerSpoke` grava `team` com `wa_kind` nulo e aplica `team_reply`.
- `linkPhoneTickets`: tickets e mensagens com `tenant_id` nulo, mesmo `phone_key`, não resolvidos. Chamada na mesma transação dos dois vínculos.

- [ ] Testes: mesmo `externalId` duas vezes = um chamado e uma mensagem; dois `open` em paralelo com o mesmo motivo = um chamado; número de outra pessoa em `update` = `nao_encontrado`; texto junta "não saiu o lembrete" + "na agenda"; `answerWaiting` sem `waiting` = `null` e nada gravado; `ownerSpoke` com 2 abertos não grava; "+55 12 99218-4940" e "551292184940" são a mesma pessoa; vínculo leva o chamado aberto e não o resolvido.
- [ ] Ver falhar, implementar, conferir no CI. Commit: `chamados: abrir e responder pelo WhatsApp`.
