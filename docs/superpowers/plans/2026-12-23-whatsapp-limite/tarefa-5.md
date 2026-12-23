# Tarefa 5: porta com limite, erros e filas

**Files:** Create `src/features/messaging/metered.ts`, `tests/unit/metered.test.ts`. Modify, em `src/features/messaging/`: `port.ts`, `meta.ts`, `provider.ts`, `send.ts`, `cancel-send.ts`, `reschedule-send.ts`, `booking-send.ts`, `pay-state.ts`; e `src/features/waitlist/offer.ts`, `src/lib/errors.ts` e os testes vizinhos.

**Interfaces**
- Consome: `Reservation`, `reserveUsage`, `settleUsage` (tarefa 4), `WaKind` (tarefa 1), `TEMPLATES` (categoria).
- Produz:

```ts
// port.ts
export class MessagingQuotaError extends MessagingOfflineError { constructor(readonly reason: "no_balance" | "paused") } // message = `quota:${reason}`
export class MessagingTransientError extends Error { constructor(message?: string, readonly notSent = false) }
// novo método opcional de MessagingPort: Divulgação, sempre marketing
sendPromo?(toE164: string, text: string): Promise<{ id: string | null }>;
// metered.ts
export type UsageMeter = { reserve(kind: WaKind): Promise<Reservation>; settle: typeof settleUsage };
export function meteredPort(port: MessagingPort, meter: UsageMeter): MessagingPort;
// provider.ts
export function paidByBubbly(provider: WaTenant["provider"]): boolean; // só "gupshup"
```

**Regras de `meteredPort`**
- `sendNotice` usa a categoria de `TEMPLATES[notice.kind]`; `sendPromo` é `marketing`; `sendText`, `sendImage` e `sendVideo` são `notice`. `sendImage` e `sendVideo` ausentes na porta continuam ausentes. `sendPromo` existe sempre: usa o da porta ou, sem ele, o `sendText` dela, com peso de marketing.
- Falha ao reservar (banco, `lock_timeout`): `MessagingTransientError("usage_reserve", true)`, sem enviar.
- Depois do envio: sucesso → `sent`; `MessagingRejectedError`, `MessagingOfflineError` ou transitório com `notSent` → `released`; outro erro → continua `reserved`. O erro original sobe igual.
- Falha no acerto só gera log (`wa_usage_settle_failed`). Nunca vira erro de envio.
- Em `meta.ts`, `notSent = true` para limite de taxa (429 e `RATE_LIMIT_CODES`); em `provider.ts`, para `window_lookup` e `template_lookup`. Timeout, rede e 5xx ficam `false`.
- `messagingForTenant` separa a porta crua e a envolve quando `paidByBubbly(t.provider)`.

**Envios que abrem a Evolution direto:** `fixed-slots/actions.ts`, `payments/package-link.ts` e `public-booking/otp.ts` chamam `messagingForInstance` sem olhar o provedor. Um salão `gupshup` com instância antiga sairia pela Evolution, fora do saldo. Os três passam a usar `messagingForTenant`, com teste de que o salão `gupshup` não envia pela Evolution. O convite de equipe continua na Evolution, como a spec manda.

**Já pronto (commit `c8ba0568`):** `metered.ts`, erros, `notSent` e `payPush`. `Reservation` e o formato de `settle` moram em `metered.ts`; `usage.ts` os importa.

**Erros novos em `errors.ts`:**
- `MESSAGES_EXHAUSTED: "As mensagens do mês acabaram. Compre um pacote para voltar a enviar."`
- `MESSAGES_PAUSED: "Os envios estão pausados por causa do seu plano. Confira em Meu plano."`

`failureOf` e `waitlist/offer.ts` conferem `MessagingQuotaError` antes de `MessagingOfflineError`.

**Filas:** lembrete, reforço, resposta guardada, recibo do sinal, link vencido e Divulgação já devolvem o aviso no "offline". Em `cancel-send.ts` e `reschedule-send.ts` o "offline" perde o aviso: com `MessagingQuotaError`, seguir o caminho `retry` enquanto o horário do atendimento não passou; se passou, descartar. Em `booking-send.ts`, os dois códigos novos entram na mesma nova tentativa de `WHATSAPP_UNAVAILABLE`. Em `payPush`, os dois códigos têm título "Suas mensagens pararam" e corpo com o texto do catálogo, sem dizer "Tentei 3 vezes".

- [ ] **Step 1: testes que falham.**
  - `metered.test.ts`, com porta e medidor falsos: peso de `lembrete` (notice), `aniversario` (marketing) e `sendPromo` (marketing); sem saldo não chama a porta e lança `MessagingQuotaError`; cada desfecho acima com o acerto esperado; acerto que falha não impede o retorno do id.
  - `send-direct.test.ts`: os dois códigos. `messaging-provider*.test.ts`: `evolution` e `meta` não reservam.
  - Banco: cancelamento e remarcação sem saldo voltam para a fila e, com horário passado, são descartados; lembrete sem saldo volta com `reminder_sent_at` nulo.
- [ ] **Step 2:** rodar, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar esses arquivos e `tests/unit/meta.test.ts`, `tests/unit/notice.test.ts`, `tests/db/reschedule-notice.test.ts`, `tests/db/tenancy.test.ts`, PASS.
- [ ] **Step 5:** commit `feat(messaging): todo envio pago pela Bubbly confere o saldo`.
