# Tarefa 1: Regras e textos

**Files:** Create `src/features/chamados/rules.ts`, `src/features/chamados/texts.ts`; Test `tests/unit/chamados-rules.test.ts`, `tests/unit/chamados-texts.test.ts`.

**Produces (`rules.ts`):**
```ts
export type TicketStatus = "open" | "in_progress" | "waiting" | "resolved";
export type TicketEvent = "customer_message" | "team_reply" | "team_ask" | "team_resolve" | "reopen" | "auto_close";
export type TicketReason = HandoffReason;            // import type de suporte-ia/agent
export type TicketRef = { number: number; title: string; status: TicketStatus; reason: TicketReason | null; resolvedAt: Date | null; createdAt: Date };
export const STATUS_LABEL: Record<TicketStatus, string>; // Aberto, Em andamento, Esperando você, Resolvido
export function nextStatus(s: TicketStatus, e: TicketEvent): TicketStatus | null; // null = não permitido
export function canReopen(t: { status: TicketStatus; resolvedAt: Date | null }, now: Date): boolean;
export function titleFrom(body: string): string;     // 1ª linha, até 60, sem partir palavra (reusar `preview`)
export function defaultTitle(r: TicketReason): string;
export function joinTarget(open: TicketRef[], reason: TicketReason, hinted: number | null, now: Date): number | null;
```
**Produces (`texts.ts`):** `openedText(n, title)`, `receivedText(n, title)`, `joinedText(n)`, `teamText(kind: "reply" | "ask" | "resolve", n, body)`, `autoClosedText(n)`, `customerUpdateText(n, "respondeu" | "reabriu" | "confirmou")` (todos `string`); `ticketPush(n): PushPayload` (url `/ajustes/suporte?chamado=n`, tag `chamado-n`); `ownerTicketAlert(n, what: "novo" | "resposta" | "reaberto", reason: TicketReason | null): PushPayload` (url `/admin/suporte?chamado=n`, tag `chamado-n`).

**Transições:** `customer_message`: open→open, in_progress→in_progress, waiting→open, resolved→null. `team_reply`: open|in_progress|waiting→in_progress, resolved→null. `team_ask`: não resolvido→waiting. `team_resolve`: não resolvido→resolved. `reopen`: só resolved→open. `auto_close`: só waiting→resolved.

**`joinTarget`:** número sugerido, se está em `open`; senão o de mesmo motivo criado há menos de 10 min; senão, com 3 ou mais em `open`, o mais recente; senão `null` (abre novo).

**Textos fixos:**
- aberto: `Abri o chamado #1042: lembrete não está saindo. Te aviso por aqui quando tiver novidade 🫧`
- recebido (app): `Recebemos o chamado #1042: lembrete não está saindo. Te aviso por aqui quando tiver novidade 🫧`
- juntou: `Juntei isso ao seu chamado #1042. Te aviso por aqui quando tiver novidade 🫧`
- responder: `Sobre o chamado #1042:\n<texto>`; pedir: o mesmo + `\n\nMe responde por aqui que eu encaminho.`; resolver: `Chamado #1042 resolvido ✅\n<texto>\n\nDeu certo por aí?`
- encerrado: `Encerrei o chamado #1042 porque ficou sem resposta. Se ainda precisar, é só me escrever 🫧`
- respondeu: `Anotei no chamado #1042 e já avisei a equipe 💜`; reabriu: `Reabri o chamado #1042 e já avisei a equipe 💜`; confirmou: `Que bom que deu certo! 💜`
- dono: `Chamado #1042: erro no app.` (motivos de `HUMAN_ALERT_REASON`, exportar de `alerts-text.ts`; sem motivo, `aberto pelo app`), `Resposta no chamado #1042.`, `Chamado #1042 reaberto.`

Título padrão: dinheiro "Dúvida de pagamento", cancelamento "Pedido de cancelamento", exclusao "Apagar conta ou dados", reembolso "Pedido de reembolso", bug "Problema no app", reclamacao "Reclamação", pediu_pessoa "Quer falar com uma pessoa", nao_sei "Dúvida", complicou "Precisa de ajuda da equipe".

- [ ] Testes: cada par situação x evento da tabela; `canReopen` com 7 dias menos 1 s (sim) e mais 1 s (não); `titleFrom` de texto com 200 caracteres e quebra de linha tem até 61 e não parte palavra; `joinTarget` nos 4 caminhos e com número sugerido fora da lista (ignora); todo motivo tem título; textos exatos acima; nenhum push contém o título.
- [ ] Rodar e ver falhar. Implementar. Rodar e ver passar.
- [ ] Commit: `chamados: regras e textos`.
