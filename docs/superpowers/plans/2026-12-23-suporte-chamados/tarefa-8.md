# Tarefa 8: Envios e rotinas

**Files:** Create `src/features/chamados/outbox.ts`; Modify `src/worker/index.ts`, `src/features/chamados/core.ts` e `admin-write.ts` (passam a gravar `pending`), `admin-actions.ts` e `ui/AdminTicketSheet.tsx`, `src/features/retention/run.ts`, `src/features/admin/alerts.ts` e `alerts-text.ts`; Test `tests/unit/chamados-outbox.test.ts`, `tests/db/chamados-outbox.test.ts`, `tests/unit/admin-alerts.test.ts`.

**Produces:**
```ts
export type OutboxDeps = { state(): Promise<WaState>; port: Pick<MessagingPort, "sendText"> | null; optedOut(phone: string): Promise<boolean>; now(): Date; pause(): Promise<void> };
export function runTicketOutbox(deps: OutboxDeps): Promise<{ sent: number; failed: number; skipped: number }>;
export function autoCloseTickets(now: Date): Promise<number>;
export function retryTicketMessage(messageId: string): Promise<ActionResult>; // admin-actions.ts, só `failed`
```
- Mensagem com `wa_kind` num chamado com telefone nasce `pending`; sem telefone, `none`. A RLS da 0159 só deixa o salão gravar `none`: a migration da próxima livre troca a policy para aceitar `system` + `received` + `pending`. Linhas antigas `none` não são tocadas.
- Fila `support-ticket-outbox`, `* * * * *`, até 20 por rodada, 1 a 3 s entre envios. `state() !== "open"` ou porta nula: sai sem mexer em nada.
- Reserva: `update … set wa_status='sending', wa_claimed_at=now … where id in (select … where wa_status='pending' order by created_at limit 1 for update skip locked) returning`. Uma por vez, com ordem mantida dentro do chamado.
- Texto por `wa_kind`: `receivedText`, `teamText`, `autoClosedText`. Depois: grava em `bolha_messages` (`out`, `notice`; cria o contato se faltar), zera `human_until` em `reply`, `ask` e `resolve`, `sent`. Falha nessa gravação não volta para `pending`.
- `MessagingOfflineError`: volta a `pending` sem contar, encerra a rodada. `MessagingRejectedError`: `failed`. Outro erro: `wa_attempts + 1`, `pending` até 5, depois `failed`. `sending` há mais de 5 min: `failed`. `pending` há mais de 24 h: `failed`. PARAR: `skipped`.
- `autoCloseTickets`, na fila `support-ticket-close` (`0 13 * * *`, 10:00 BRT): `waiting` com `status_changed_at` há mais de 7 dias e nenhuma mensagem `in` do telefone em `bolha_messages` depois disso → `auto_close`, mensagem `system` `auto_close`.
- Retenção: resolvidos com salão há mais de 365 dias; sem salão, 90.
- `Digest.staleTickets` = `waiting_since` há mais de 24 h, não resolvido; `digestAlert` acrescenta "2 chamados esperando há mais de 24 h" logo depois do WhatsApp caído.
- Admin: selo por mensagem: enviado no WhatsApp, na fila, falhou + "Enviar de novo", "a pessoa pediu para parar".

- [ ] Testes: número fora do ar por 60 rodadas e depois `open` = 1 envio e `wa_attempts` 0; duas rodadas em paralelo = 1 envio; recusado = `failed` sem repetir; 5 erros = `failed`; PARAR = `skipped`; `sending` preso = `failed`, sem envio; encerramento não pega quem escreveu; digest singular, plural e zero.
- [ ] Ver falhar, implementar, ver passar. Commit: `chamados: avisos no WhatsApp e rotinas`.
