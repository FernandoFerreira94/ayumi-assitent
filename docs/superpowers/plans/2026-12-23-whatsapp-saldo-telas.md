# Saldo e compra de mensagens do WhatsApp oficial: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a dona vê quantas mensagens usou no mês, é avisada aos 80% e aos 100% e compra um pacote pelo Mercado Pago.

**Architecture:** as telas só leem `loadWaBalance` (PR 504). A compra é um pagamento único no Checkout Pro, na mesma conta que recebe as assinaturas, aplicado por uma função idempotente que três caminhos chamam: webhook, volta à tela e worker. Os avisos saem de um job do worker, com marca no banco para não repetir.

**Tech Stack:** Next.js 16, Drizzle, Postgres (RLS), pg-boss, vaul, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-whatsapp-gupshup-pacotes-design.md` (§6, §7.1 e §7.2). Prancha aprovada: `../bubbly/prancha-whatsapp-oficial-mensagens.html`, seções 1 e 2.

## Global Constraints

- Só salão com `whatsapp_provider = 'gupshup'` (`paidByBubbly`) vê saldo, faixa e aviso. Para `evolution` e `meta`, nada muda e nenhuma consulta nova roda.
- Pacotes: `msgs_500` por R$ 44,90 e `msgs_1000` por R$ 84,90, lidos de `billing/packs.ts`. O valor nunca vem do navegador.
- Saldo só entra com pagamento `approved`, em BRL, com o valor exato e na conta recebedora certa.
- Só a dona compra (`canAs(me, "billing.manage")`). Telas em quantidade, nunca em custo por mensagem.
- App da loja (`isNativeShell`) não vende: sem preço, botão ou convite para comprar (`docs/modulos/apps-loja.md`).
- Tela: ler `docs/regras-ui.md` e usar `webcode-components`. Ação em folha (`features/whatsapp/Sheet.tsx`). Conferir em 390, 768 e 1280 px.
- Erros de tela só em `src/lib/errors.ts`. Log sem telefone, e-mail ou corpo do Mercado Pago.
- Migration só aditiva, com rollback no cabeçalho. Número previsto: `0163` (0161 é do PR 505; 0162 é do agente de IA). Conferir na `origin/main` antes de criar. Aplicar só em Postgres local `_test`.
- Sem dependência nova. Commit por tarefa, só com os arquivos dela.

## Decisões tomadas neste plano

1. **Checkout Pro, com saída para o Mercado Pago**, como na prancha. Pix e cartão filtram os meios por `excluded_payment_types`. O saldo da conta Mercado Pago não pode ser excluído e continua aparecendo lá.
2. **Clique repetido reusa a compra pendente** do mesmo pacote e forma de pagamento, por até 23 h. O link do Mercado Pago vence em 24 h.
3. **Pagamento atrasado que chega depois vale**: uma compra já dada como `cancelled` vira `approved` se o dinheiro entrou. Só `refunded` é final.
4. **Contestação do cartão conta como reembolso** (`refunded`). Reembolso parcial mantém o pacote.
5. **Aviso uma vez por mês e por limite.** A prancha diz "uma vez no mês". Se ela comprar e o pacote também acabar, avisa de novo, porque a segunda parada em silêncio seria pior.
6. **O push dos 100% diz "Suas mensagens pararam. Toque para ver."** O texto da prancha convida a comprar, e o mesmo push chega ao app da loja, onde isso é vedado.
7. **Plano atrasado não libera compra**, porque o pacote também fica parado. A faixa mostra o motivo e leva a Ajustes > Plano.
8. **Sem cobrança ligada** (`BILLING_ENABLED`), não há botão. Aos 100%, a faixa diz quando volta.

**Fica para depois:** parabéns pelo celular (plano próprio), parabéns automático e Divulgação (parte 4), adaptador da Gupshup (parte 2), pacotes nos números do admin.

## Review Focus

1. O mesmo aviso de pagamento chega duas vezes, ou webhook e volta à tela aplicam juntos: um pacote só (tarefa 3).
2. Cartão recusado e, em seguida, Pix aprovado na mesma compra: o saldo entra (tarefa 3).
3. Dois pagamentos aprovados para a mesma compra: um pacote, e erro no log para devolver o segundo (tarefa 3).
4. Pagamento feito às 23h50 de 31/12 e confirmado em janeiro: validade contada de dezembro, até 31/01 (tarefa 3).
5. Dona sem push ligado, ou push com falha: a faixa aparece do mesmo jeito, e a falha não prende a marca (tarefas 5 e 6).

---

### Tarefa 1: situação do saldo

**Files:** Modify `src/features/billing/wa-balance.ts`, `tests/unit/wa-balance.test.ts`.

**Interfaces**
- Produz:

```ts
export type WaLevel = "ok" | "warn" | "stop";
export function waLevel(b: Pick<WaBalance, "limit" | "used" | "remaining">): WaLevel;
// WaBalance ganha:
//   packLimit: number        parte de `limit` que veio de pacotes
//   packCount: number        quantos pacotes com saldo havia no começo do mês
//   packUntil: Date | null   vencimento (exclusivo) do primeiro pacote com saldo no começo do mês
```

`stop` = `remaining <= 0`; `warn` = `used >= limit * 0.8`. O retorno zerado de `readBalance` (`messaging/usage.ts`) ganha `packLimit: 0`, `packCount: 0` e `packUntil: null`.

- [ ] **Step 1: testes que falham**
  - franquia 1.200: 959 usadas = `ok`; 960 = `warn`; 1.199 = `warn`; 1.200 = `stop`;
  - 1.200 usadas com pacote de 500: `limit` 1.700, `packLimit` 500, `waLevel` = `ok`; com 1.360 usadas, `warn`;
  - dois pacotes, vencendo em 31/12 e 31/01: `packCount` = 2 e `packUntil` é o de dezembro; sem pacote, 0 e `null`;
  - faixa reduzida, 2.000 usadas de 1.200: `stop`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/wa-balance.test.ts`, FAIL.
- [ ] **Step 3:** implementar. Os três campos de pacote são lidos depois dos meses passados e antes do gasto do mês atual.
- [ ] **Step 4:** rodar de novo e `pnpm typecheck`, PASS.
- [ ] **Step 5:** commit `feat(billing): situação do saldo de mensagens`.

### Tarefa 2: banco e porta do Mercado Pago

**Files:** Create `src/db/migrations/0163_wa_pack_checkout.sql`. Modify `src/db/schema.ts`, `src/features/billing/gateway.ts`, `src/features/billing/mercadopago-billing.ts`, `tests/unit/billing-mercadopago.test.ts`, `tests/db/billing-schema.test.ts`.

**Interfaces**
- Produz, na migration e no schema:
  - `billing_message_packs.method text CHECK (method IN ('pix', 'card'))` e `checkout_url text`, ambos nulos;
  - `wa_usage_alerts (tenant_id uuid REFERENCES tenants ON DELETE CASCADE, month text, level text CHECK (level IN ('warn', 'stop')), usage_limit integer, created_at timestamptz DEFAULT now(), PRIMARY KEY (tenant_id, month, level, usage_limit))`, com RLS ligada e sem acesso para `app_user`. No schema: `waUsageAlerts`.
- Produz, em `BillingGateway`:

```ts
export type PackMethod = "pix" | "card";
export type MpPackPayment = {
  id: string;
  status: MpAuthorizedPayment["paymentStatus"];
  externalReference: string | null;
  amountCents: number;
  currency: string;
  collectorId: string | null;
  approvedAt: Date | null;
};
createPackCheckout(i: {
  packRowId: string; title: string; amountCents: number; method: PackMethod;
  returnUrl: string; failureUrl: string; notificationUrl: string; expiresAt: Date;
}): Promise<{ url: string }>;
getPayment(id: string): Promise<MpPackPayment>;
findPayments(externalReference: string): Promise<MpPackPayment[]>;
```

**Regras**
- `POST /checkout/preferences`, idempotência = `packRowId`. Corpo: um item (`quantity: 1`, `currency_id: "BRL"`, `unit_price` numérico em reais), `external_reference`, `notification_url`, `back_urls` (`success` e `pending` = `returnUrl`; `failure` = `failureUrl`), `auto_return: "approved"`, `expires: true`, `expiration_date_to`, `payment_methods.installments: 1`. A url é `init_point`.
- Exclusões: `pix` tira `credit_card`, `debit_card`, `prepaid_card`, `ticket` e `atm`; `card` tira `bank_transfer`, `ticket` e `atm`. Os ids ficam numa constante só: a documentação lida não confirma a lista completa (ver "Antes de ligar").
- `GET /v1/payments/{id}` com `MP_ID` conferido; `GET /v1/payments/search?external_reference=…&sort=date_created&criteria=desc`.
- Pagamento `in_process` e status desconhecido viram `pending` (já é a regra de `paymentStatus`).

- [ ] **Step 1: testes que falham** (com `fetchImpl` falso)
  - 4.490 centavos viram `unit_price` 44.9; `external_reference` é o id da linha; a url devolvida é a de `init_point`;
  - `pix` exclui `credit_card` e não exclui `bank_transfer`; `card` faz o contrário;
  - `getPayment` lê `transaction_amount` "44.90" e 44.9 como 4.490, e `collector_id` numérico como texto;
  - `getPayment("../x")` lança `MpApiError` sem chamar a rede;
  - banco: `app_user` não lê `wa_usage_alerts`; `method = 'boleto'` é recusado.
- [ ] **Step 2:** rodar os dois arquivos, FAIL.
- [ ] **Step 3:** implementar. Atualizar os gateways falsos dos testes atuais que o typecheck apontar.
- [ ] **Step 4:** aplicar a migration no banco `_test`, rodar de novo e `pnpm typecheck`, PASS.
- [ ] **Step 5:** commit `feat(billing): pagamento único no Mercado Pago`.

### Tarefa 3: compra e confirmação

**Files:** Create `src/features/billing/pack-purchase.ts`, `src/features/billing/pack-actions.ts`, `tests/db/billing-packs-purchase.test.ts`. Modify `src/features/billing/webhook.ts`, `src/features/billing/sync-run.ts`, `src/lib/errors.ts`, `tests/db/billing-webhook.test.ts`, `tests/db/billing-sync.test.ts`.

**Interfaces**
- Consome: a porta e as colunas da tarefa 2; `packValidUntil`, `getPack`, `canCheckout`, `billingCollectorId`, `loadAllowance`.
- Produz:

```ts
// pack-purchase.ts
export type PackApplied = "approved" | "refunded" | "unchanged" | "ignored";
export async function applyPackPayment(db: Db, p: MpPackPayment, collector: string | null): Promise<{ applied: PackApplied; tenantId?: string }>;
export async function openPackCheckout(db: Db, gw: BillingGateway, i: { tenantId: string; pack: MessagePack; method: PackMethod }, now: Date): Promise<{ url: string } | { code: ErrorCode }>;
export async function syncPendingPacks(db: Db, gw: BillingGateway, now: Date, tenantId?: string): Promise<{ checked: number; approved: number; failed: number }>;
// pack-actions.ts ("use server")
export async function buyPackAction(input: { packId: unknown; method: unknown }): Promise<ActionResult<{ url: string }>>;
export async function syncMyPacksAction(): Promise<ActionResult<{ confirmed: boolean }>>;
```

**Regras**
- `applyPackPayment` trava a linha por `external_reference` (`for update`). Referência que não é UUID ou não existe: `ignored`. É o que ocorre com os pagamentos das assinaturas, que chegam no mesmo tópico.
- Valor, moeda ou conta recebedora diferente: `ignored`, com log `billing_pack_mismatch` (id da linha, sem valores).
- `approved` numa linha `pending`, `rejected` ou `cancelled`: grava `mp_payment_id`, `paid_at = approvedAt`, `valid_until = packValidUntil(approvedAt)`. Sem `approvedAt`, usa a hora atual.
- `rejected`, `cancelled` e `pending` do Mercado Pago não mudam a linha: ela pode tentar de novo na mesma compra.
- `refunded` e `charged_back` só valem para o `mp_payment_id` gravado, ou para linha ainda sem pagamento.
- Linha já aprovada e outro `mp_payment_id` aprovado: `unchanged`, com log de erro `billing_pack_double_payment`.
- `openPackCheckout`: trava consultiva por salão (`billing-pack:<tenant>`); reusa a pendente com `checkout_url` e menos de 23 h; mais de 5 compras criadas em 1 h devolve `RATE_LIMITED`. Grava a linha antes de chamar o Mercado Pago, e um novo clique depois de falha reaproveita a linha. A trava não fica presa durante a chamada externa. `returnUrl` = `${BETTER_AUTH_URL}/ajustes/whatsapp?comprou=1`; `failureUrl` = a mesma tela sem o parâmetro; `notificationUrl` = `${BETTER_AUTH_URL}/api/billing/mercadopago?source_news=webhooks`.
- `buyPackAction` recusa, nesta ordem: sem `billing.manage` (`FORBIDDEN`), entrada inválida (`VALIDATION`), `!canCheckout` ou salão que não é `paidByBubbly` (`BILLING_UNAVAILABLE`), direito negado (`WA_PACK_PLAN_INACTIVE`: "Regularize seu plano em Ajustes > Plano para comprar mensagens.").
- Webhook: aceita o tópico `payment`, relê com `getPayment` e aplica. A ordem atual (assinatura, chave, repetição, leitura) não muda.
- `syncPendingPacks`: compras `pending` com mais de 2 min (sem espera quando vem `tenantId`), por `findPayments`; aprovado vence os outros. Sem aprovado e com mais de 48 h, vira `cancelled`. Entra em `runBillingSync`, e uma falha nela não derruba as assinaturas.
- `syncMyPacksAction`: `confirmed` = o salão tem pacote `approved` com `paid_at` nos últimos 30 min.

- [ ] **Step 1: testes que falham** (Postgres real, gateway falso)
  - aprovado grava as três colunas e `loadWaBalance` sobe 500; aplicado duas vezes em `Promise.all`, continua 500;
  - recusado e depois aprovado: `approved`; segundo pagamento aprovado: `unchanged`;
  - aprovado em 31/12 às 23h50 de Brasília, aplicado em 01/01: `valid_until` = 01/02 às 00:00 de Brasília;
  - valor de R$ 0,01, moeda USD ou outra conta: `ignored`, linha segue `pending`;
  - reembolso do pagamento gravado: `refunded` e o saldo cai; reembolso de outro pagamento: `unchanged`;
  - `cancelled` por tempo e depois aprovado: `approved`;
  - dois `openPackCheckout` juntos: uma linha e a mesma url; trocar para `card` cria outra;
  - `buyPackAction` como gerente: `FORBIDDEN`; plano `past_due`: `WA_PACK_PLAN_INACTIVE`; `packId: "msgs_9"`: `VALIDATION`;
  - webhook `payment` assinado aplica; com assinatura inválida, 401; pagamento de assinatura, `ignored`;
  - `runBillingSync` aprova a compra cujo aviso se perdeu.
- [ ] **Step 2:** rodar os três arquivos, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar `pnpm vitest run tests/db/billing-packs-purchase.test.ts tests/db/billing-webhook.test.ts tests/db/billing-sync.test.ts`, PASS.
- [ ] **Step 5:** commit `feat(billing): compra de pacote de mensagens`.

### Tarefa 4: cartão do saldo e folha de compra

**Files:** Create `src/features/whatsapp/usage-view.ts`, `src/features/whatsapp/UsageCard.tsx`, `src/features/whatsapp/BuyPackSheet.tsx`, `src/features/whatsapp/PackConfirming.tsx`, `tests/unit/wa-usage-ui.test.tsx`, `tests/db/wa-usage-view.test.ts`. Modify `src/features/settings/connection-bodies.tsx`, `src/features/whatsapp/official.ts`, `src/features/whatsapp/OfficialCard.tsx`, `src/app/(app)/ajustes/whatsapp/page.tsx`.

**Interfaces**
- Consome: `waLevel`, `loadWaBalance`, `buyPackAction`, `syncMyPacksAction`, `packs`.
- Produz:

```ts
export type UsageView = {
  level: WaLevel;
  used: number;
  limit: number;
  packLimit: number;
  packCount: number;
  /** Último dia em que o primeiro pacote vale, "2027-01-31" */
  packLastDay: string | null;
  month: string; // "2026-12"
  paused: "past_due" | "no_plan" | "individual" | null;
  canBuy: boolean;
  /** Último dia de um pacote comprado agora */
  newPackLastDay: string;
};
/** null quando o salão não envia pelo saldo da Bubbly, ou está só para consulta ou encerrado. */
export async function loadUsageView(tenantId: string, who: { paysPlan: boolean; native: boolean }, now?: Date): Promise<UsageView | null>;
```

`canBuy` = `paysPlan && !native && direito ok && billingEnabledFor(tenantId)`. Na conta de teste a folha abre, e a action responde `BILLING_UNAVAILABLE`, como já ocorre no plano. `native` vem do user agent no servidor (`isNativeShell`), como em `app/login/page.tsx`.

**Textos fixos**
- Título "Mensagens de dezembro"; "**940** de 1.200 usadas"; "Lembrete, confirmação e resposta gastam 1." e "Divulgação e parabéns automático gastam 10." (números de `WA_UNITS`); botão "Comprar mensagens".
- Com pacote: "Inclui 500 do pacote, que vale até 31/01." Com pacotes de vencimentos diferentes: "Inclui 1.500 de pacotes. O primeiro vence em 31/12."
- Em pausa por plano, no lugar da barra: "Seu plano está com o pagamento atrasado. As mensagens estão paradas." (`past_due`), "Sem plano ativo, as mensagens ficam paradas." (`no_plan`) e "O plano Individual não inclui o WhatsApp oficial." (`individual`). Link "Ver plano" só para a dona e fora do app da loja.
- Folha "Comprar mensagens": pacotes de `packs`; "Vale até 31 de janeiro, o fim do mês que vem. As do plano são usadas primeiro."; Pix (já marcado) e Cartão; "Pagar R$ 44,90"; "Pagamento único pelo Mercado Pago. O saldo entra quando o pagamento é confirmado."
- Cartão do WhatsApp em `stop`: "O Bubbly não envia nada até ter saldo. As mensagens das clientes continuam chegando, e você pode responder pelo app do WhatsApp no celular." Entra como `stopped?: boolean` em `OfficialCard` e substitui "Avisos aprovados".

**Regras**
- `usesOfficialWhatsApp` devolve `true` para `gupshup`, para a tela não mostrar o QR code. A conexão em si é da parte 2.
- Barra com `role="progressbar"`, limitada a 100%. Pacote e forma de pagamento são `radio` de verdade, com teclado. A cor nunca é o único sinal.
- "Pagar" fica ocupado até sair da página (`window.location.assign`). Com erro, a folha continua aberta com `messageFor(code)`.
- `?comprar=1` abre a folha, se `canBuy`. `?comprou=1` mostra `PackConfirming`: chama `syncMyPacksAction` a cada 4 s por até 60 s, depois limpa o endereço e atualiza a tela. Se não confirmar: "O pagamento ainda não foi confirmado. O saldo entra sozinho quando for."

- [ ] **Step 1: testes que falham**
  - `loadUsageView`: `evolution` = `null`; dona com cobrança ligada = `canBuy`; gerente, app da loja e `past_due` = sem compra;
  - cartão: 960 de 1.200 mostra "960" e `aria-valuenow="960"`; 2.000 de 1.200 não passa de 100% da barra; sem `canBuy`, nenhum "Comprar" nem "R$" no HTML;
  - folha: escolher 1.000 muda o botão para "Pagar R$ 84,90"; erro da action aparece e o botão volta;
  - `stopped` troca "Avisos aprovados" pelo texto acima.
- [ ] **Step 2:** rodar os dois arquivos, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar, PASS. Subir o app no banco local com um salão `gupshup` e comparar com 1a, 1b, 1c, 1e e 2 da prancha, em 390, 768 e 1280 px. Guardar os prints para o PR.
- [ ] **Step 5:** commit `feat(whatsapp): saldo e compra de mensagens em Ajustes`.

### Tarefa 5: faixa em todas as telas

**Files:** Create `src/features/shell/UsageBanner.tsx`, `tests/unit/usage-banner.test.tsx`. Modify `src/features/shell/TopBanner.tsx`, `src/app/(app)/layout.tsx`.

**Interfaces**
- Consome: `UsageView` e `loadUsageView` (tarefa 4).
- Produz: `UsageBanner({ view, paysPlan }: { view: UsageView; paysPlan: boolean })`. `TopBanner` ganha `href?: string` (padrão `/ajustes/plano`) e `tone?: "info" | "warn" | "stop"` (padrão `info`, igual a hoje; `stop` usa `role="alert"`).

| Situação | Texto | Link |
|---|---|---|
| 80%, só para a dona | Você já usou 80% das mensagens deste mês. | Comprar |
| 100%, com `canBuy` | Suas mensagens pararam. Compre um pacote para voltar a enviar. | Comprar |
| 100%, sem `canBuy` | Suas mensagens pararam. Elas voltam no dia 1º. | nenhum |
| `past_due`, `no_plan`, `individual` | o texto da tarefa 4 | Ver plano (dona, fora do app da loja) |

**Regras**
- "Comprar" leva a `/ajustes/whatsapp?comprar=1`. Sem `canBuy`, a faixa dos 80% sai sem link.
- O layout lê `t.whatsapp_provider` na consulta que já faz e só chama `loadUsageView` para `gupshup`. Conta só para consulta mostra só `ReadOnlyBanner`. Falha ao ler o saldo vai para o log e não derruba a tela.

- [ ] **Step 1: testes que falham:** uma asserção por linha da tabela; gerente aos 80% não vê nada; `TopBanner` sem as props novas gera o mesmo HTML de antes.
- [ ] **Step 2:** `pnpm vitest run tests/unit/usage-banner.test.tsx`, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar, PASS, e conferir no app local as faixas de 80% e 100% no Painel e em Ajustes.
- [ ] **Step 5:** commit `feat(shell): faixa do saldo de mensagens`.

### Tarefa 6: push dos 80% e dos 100%, e fichas

**Files:** Create `src/features/billing/wa-alerts.ts`, `tests/db/wa-alerts.test.ts`. Modify `src/worker/index.ts`, `docs/modulos/assinatura.md`, a ficha de envio em `docs/modulos/whatsapp/`, `docs/ROADMAP.md`.

**Interfaces**
- Consome: `waUsageAlerts` (tarefa 2), `waLevel`, `loadWaBalance`.
- Produz:

```ts
export type AlertDeps = { pushOwners: (tenantId: string, msg: PushPayload) => Promise<PushRun> };
export async function runWaAlerts(deps: AlertDeps, now?: Date): Promise<{ warned: number; stopped: number; failed: number }>;
```

**Regras**
- Fila `wa-alerts`, a cada 5 min, só salões `gupshup` abertos. Não depende de `BILLING_ENABLED`.
- Textos: `warn` "Você já usou 80% das mensagens deste mês."; `stop` "Suas mensagens pararam. Toque para ver." Título "bubbly", url `/ajustes/whatsapp`, tags `saldo-80` e `saldo-100`. Só aparelhos da dona, como em `realClosureDeps().pushTenant`: extrair esse envio para uma função usada pelos dois.
- Grava a marca (`onConflictDoNothing`) antes de enviar. Se o envio lançar, ou todos os aparelhos falharem, apaga a marca para tentar de novo. Dona sem aparelho: a marca fica.
- Direito negado: sem push. `past_due` já tem o aviso de cobrança.

- [ ] **Step 1: testes que falham**
  - 960 de 1.200: um push; segunda rodada: nenhum; duas rodadas em `Promise.all`: um só;
  - 1.200 direto: só o dos 100%; compra de 500 e uso até 1.700: outro push de 100%;
  - virada do mês: volta a avisar; envio que lança: a rodada seguinte envia;
  - salão `evolution`: nada; falha num salão não impede o outro.
- [ ] **Step 2:** `pnpm vitest run tests/db/wa-alerts.test.ts`, FAIL.
- [ ] **Step 3:** implementar e atualizar as fichas (rota com o tópico `payment`, tabela nova, regra do app da loja).
- [ ] **Step 4:** `pnpm typecheck`, `pnpm lint` e `pnpm test`, PASS.
- [ ] **Step 5:** commit `feat(worker): avisos do saldo de mensagens`. Abrir o PR em rascunho, com os prints da tarefa 4.

## Antes de ligar para um salão

Só com OK do Fernando. Nada disto impede juntar o PR, porque nenhum salão usa `gupshup`.

1. No ambiente de teste do Mercado Pago, abrir uma compra em Pix e outra em cartão e conferir: os meios que aparecem, a assinatura do aviso vinda de `notification_url` e o reembolso.
2. Se o aviso não vier assinado, cadastrar o tópico "Pagamentos" na aplicação "Bubbly Assinaturas" e tirar `notificationUrl`.
3. Migration em produção no deploy.
