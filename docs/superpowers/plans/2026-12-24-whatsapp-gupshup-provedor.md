# Ligação dos salões à Gupshup: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um salão do Empresa conecta o próprio número e envia e recebe pela Gupshup, com o saldo que já existe.

**Architecture:** a Gupshup vira o terceiro provedor atrás de `MessagingPort`. A regra de janela de 24h e modelo sai de `meta.ts` para um arquivo comum; cada provedor fornece só o transporte. O webhook reusa os tradutores da Meta, porque os eventos v3 têm o mesmo formato. Tudo fica atrás de `WHATSAPP_GUPSHUP_ENABLED`.

**Tech Stack:** Next.js 16, Drizzle, Postgres (RLS), pg-boss, Vitest. Sem dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-22-whatsapp-gupshup-pacotes-design.md` (§7.3, §8 item 2, §9 e §10). O limite (§7.1) e os pacotes (§7.2) já estão na main (PRs 504 e 516).

## Global Constraints

- `WHATSAPP_GUPSHUP_ENABLED !== "1"`: sem porta, sem conexão, sem job, e o webhook responde 200 sem processar. Para `evolution` e `meta` o comportamento não muda.
- Host único: `https://partner.gupshup.io`. Token só no cabeçalho; nunca em log, erro ou URL. Log sem telefone, texto ou corpo da resposta.
- Tokens e segredos no banco sempre por `writeToken`/`readToken`.
- Todo envio passa por `chargedPort`. Nenhum código novo chama a Gupshup para enviar fora da porta.
- Migration só aditiva, com rollback no cabeçalho. Número previsto: `0167` (0166 é do sinal geral do link). Conferir na `origin/main` antes de criar. Aplicar só em Postgres local `_test`; em produção, só com OK do Fernando.
- Testes com `fetch` falso. Nenhum teste chama a Gupshup de verdade.
- Commit por tarefa, só com os arquivos dela. Testes de banco com `BETTER_AUTH_URL` e `BETTER_AUTH_SECRET` definidos, como no CI.

## O que depende da Gupshup

| Tarefas | Podem começar agora? |
|---|---|
| 1 a 6 | Sim. Usam só o que a documentação publica. |
| 7 (conectar) | Escrever só depois da resposta sobre a conexão pela nossa janela (beta, "select partners only"). |
| 8 (teste real) | Depois da conta Partner aprovada, com saldo, e da tarefa 7. |

**A documentação não diz, ou se contradiz.** Cada ponto fica num lugar só do código e é conferido na tarefa 8:

1. Se o `messages[].id` do envio é o id da Gupshup (`gs_id`) ou o da Meta (`wamid`). O plano assume `gs_id`, pelo exemplo `GUPSHUP_MESSAGE_ID`.
2. Se o token do app vai puro ou com `Bearer`. O plano usa puro, como nas páginas de envio.
3. O que volta no envio com a carteira vazia. Só existe o código 1003 ("Wallet Balance Low"), sem status HTTP.
4. Se o endereço da mídia recebida abre sem token.
5. Se um número desconectado aqui pode ser ligado depois por outro salão ou outro fornecedor sem suporte deles.
6. Qual é o app da Gupshup na solução da Meta: `340384197887925` ou `2281283925530161`.

## Decisões tomadas neste plano

1. **Conexão pela nossa janela da Meta**, como no desenho: `POST /partner/tpp/app` com `wabaId` e `phone`. Responde à pergunta 2 do §9, mas está em beta. Se negarem, a alternativa é o link de cadastro deles (`GET /partner/app/{id}/onboarding/embed/link`, vale 5 dias), e só a tarefa 7 muda.
2. **Token geral** é o Universal Token, criado à mão, na variável `GUPSHUP_PARTNER_TOKEN`. O vencimento é lido do próprio token.
3. **Token do salão** vale 24h e é trocado quando faltam 2h. O limite deles é de 3 ativos por app; com essa folga há no máximo 2.
4. **Dois ids, uma tabela de tradução.** Guardamos o `gs_id` nas mensagens e no saldo, e `whatsapp_gupshup_ids` traduz o `wamid` da resposta citada. Assim nenhum dos mais de 30 pontos que gravam `external_id` muda.
5. **Carteira vazia não é culpa do salão:** vira falha temporária com `notSent`, o saldo dele volta e a fila tenta de novo. O dono do Bubbly é avisado.
6. **O código do agendamento online vira modelo de autenticação nos dois provedores oficiais.** O formato de envio é o mesmo, e hoje a Meta também não atende esse caso.
7. **Sem tela nova.** O cartão e a folha de conectar do oficial servem à Gupshup.

**Fica para depois:** parabéns pelo celular, Divulgação e parabéns automático (parte 4 do desenho); passar o número de suporte da Evolution para a Gupshup.

## Review Focus

1. A cliente responde citando o lembrete: a citação traz o `wamid`, e a resposta precisa achar o horário certo (tarefas 2 e 4).
2. App e worker trocam o token do mesmo salão ao mesmo tempo: um token novo só, sem estourar os 3 ativos (tarefa 2).
3. Evento com o segredo do salão A e o `gs_app_id` do salão B: 401 e nada gravado (tarefa 4).
4. Falha avisada só com `gs_id`, sem `wamid`: o saldo volta uma vez só, mesmo com o aviso repetido (tarefa 4).
5. A conexão cai no meio (app criado, inscrição falhou): tentar de novo reaproveita o app, sem criar outro nem deixar o salão "conectado" sem receber (tarefa 7).

---

### Tarefa 1: regra comum do WhatsApp oficial

Só refatoração: nenhum comportamento muda.

**Files:** Create `src/features/messaging/official-port.ts`, `src/features/messaging/official-account.ts`. Modify `src/features/messaging/meta.ts`, `provider.ts`, `meta-events.ts`. Test: os atuais `tests/unit/meta.test.ts`, `tests/unit/messaging-provider-meta.test.ts`, `tests/db/meta-events.test.ts`, sem alteração.

**Interfaces**
- Produz:

```ts
// official-port.ts
export type OfficialTransport = {
  /** Corpo no formato da Cloud API; erros já traduzidos para as classes de port.ts. */
  post(payload: Record<string, unknown>): Promise<{ id: string | null }>;
  uploadJpeg(base64: string): Promise<string>; // id da mídia
};
export type OfficialRules = {
  windowOpen: (toE164: string) => Promise<boolean>;
  templateReady: (kind: TemplateKey) => Promise<boolean>;
};
export function officialPort(transport: OfficialTransport, rules: OfficialRules): MessagingPort;

// official-account.ts
export type OfficialProvider = "meta" | "gupshup";
export const isOfficial: (provider: string) => provider is OfficialProvider;
export function officialRules(tenantId: string): OfficialRules; // as duas consultas que hoje estão em providerPort
```

- `applyMetaEvents(events, push, provider: OfficialProvider = "meta")`, `markDisconnected(tenantId, reason, push, provider = "meta")` e `notifyTemplatesDone(tenantId, push, provider = "meta")`. Nesta tarefa só `meta` é aceito de fato; a tarefa 2 liga a outra tabela.

- [ ] **Step 1:** rodar os três testes acima, PASS (é a base).
- [ ] **Step 2:** mover janela, modelo, foto e a segunda tentativa do código 131047 para `officialPort`. `metaMessaging` mantém a assinatura e fornece o transporte.
- [ ] **Step 3:** os mesmos testes e `pnpm typecheck`, PASS sem editar nenhum teste.
- [ ] **Step 4:** commit `refactor(whatsapp): regra do oficial separada do transporte`.

### Tarefa 2: banco, cliente HTTP e token

**Files:** Create `src/db/migrations/0167_whatsapp_gupshup.sql`, `src/features/messaging/gupshup-api.ts`, `src/features/messaging/gupshup-token.ts`. Modify `src/db/schema.ts`, `official-account.ts`, `meta-events.ts`. Test: `tests/unit/gupshup-api.test.ts`, `tests/db/gupshup-schema.test.ts`, `tests/db/gupshup-token.test.ts`, `tests/db/billing-purge.test.ts`.

**Interfaces**
- Produz, na migration e no schema:
  - `whatsapp_gupshup_accounts` (`whatsappGupshupAccounts`): `tenant_id` PK com `ON DELETE CASCADE`; `app_id text NOT NULL UNIQUE`; `waba_id text`; `phone_number_id text NOT NULL UNIQUE`; `display_phone`, `verified_name`, `quality text`; `webhook_secret text NOT NULL` (cifrado); `app_token text`, `app_token_expires_at timestamptz` (cifrado, nulos até o primeiro uso); `connected_at`, `disconnected_at timestamptz`, `disconnect_reason text`; `templates_synced_at`, `templates_notified_at`, `app_synced_at timestamptz`;
  - `whatsapp_gupshup_ids` (`whatsappGupshupIds`): `tenant_id`, `wamid text`, `gs_id text`, `created_at`, PK `(tenant_id, wamid)`, índice em `created_at`;
  - RLS `ENABLE` e `FORCE` e política `tenant_isolation`, copiadas da 0131, nas duas. Nenhuma entra em `KEEP_TABLES`.
- Produz, em `gupshup-api.ts`:

```ts
export class GupshupError extends Error { status: number; code?: number } // mensagem: método, caminho e códigos
type Call = {
  method: "GET" | "POST" | "PUT" | "DELETE"; path: string; token: string;
  query?: Record<string, string>;
  form?: Record<string, string>; json?: unknown; multipart?: FormData; // no máximo um
};
export function gupshupCall<T>(c: Call, fetchImpl?: typeof fetch): Promise<T>; // status 0 = rede ou tempo esgotado
```

- Produz, em `gupshup-token.ts`:

```ts
/** Token do salão, trocado quando faltam menos de 2h. null = sem conta ou sem token geral. */
export function appToken(tenantId: string, now: Date, deps?: { fetchImpl?: typeof fetch; env?: Env }): Promise<string | null>;
/** Depois de um 401: descarta o token guardado, se ele tiver mais de 10 min. */
export function dropAppToken(tenantId: string, now: Date): Promise<void>;
/** Vencimento do token geral, lido do `exp` do JWT; null se não der para ler. */
export function partnerTokenExpiry(env?: Env): Date | null;
```

  Troca: `POST /partner/app/{appId}/token`, `Authorization: Bearer <token geral>`, form `name=bubbly-<epoch ms>` e `expiry=<agora + 24h - 1 min, epoch ms>`. Resposta `{ status, token, id }`. Feita dentro de `pg_advisory_xact_lock(hashtext('gupshup-token:<tenantId>'))`, relendo a linha depois da trava. É a única chamada externa dentro de transação: usar `lock_timeout` de 3s e o tempo limite normal de envio.

- [ ] **Step 1: testes que falham**
  - `gupshupCall`: form vai como `application/x-www-form-urlencoded`; erro 400 com `{"status":"error","message":"Invalid App Details +5511999990001"}` gera mensagem sem o telefone e sem o token; tempo esgotado gera `status` 0;
  - esquema: `app_user` do salão A não lê a conta nem os ids do salão B; `app_id` repetido é recusado; as duas tabelas são apagadas na limpeza de 90 dias;
  - `appToken`: com 3h de folga não chama a rede; com 1h59 troca; duas chamadas simultâneas fazem **uma** troca e devolvem o mesmo token; o valor no banco não contém o token em texto puro; 409 lança `MessagingTransientError` com `notSent = true`;
  - `dropAppToken`: token de 9 min fica, de 11 min sai;
  - `partnerTokenExpiry`: JWT com `exp` conhecido; texto que não é JWT devolve `null`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/gupshup-api.test.ts tests/db/gupshup-schema.test.ts tests/db/gupshup-token.test.ts`, FAIL.
- [ ] **Step 3:** implementar. Em `official-account.ts`, `accountTable(provider)` escolhe a tabela que `markDisconnected`, `notifyTemplatesDone` e `applyMetaEvents` atualizam.
- [ ] **Step 4:** os mesmos, mais `tests/db/billing-purge.test.ts` e `tests/db/meta-events.test.ts`, PASS.
- [ ] **Step 5:** commit `feat(whatsapp): conta e token da Gupshup por salão`.

### Tarefa 3: envio

**Files:** Create `src/features/messaging/gupshup.ts`, `src/features/messaging/gupshup-admin.ts`. Modify `provider.ts`, `window.ts`, `src/features/suporte-ia/store.ts`, `src/features/chamados/agente/findings.ts`. Test: `tests/unit/gupshup.test.ts`, `tests/unit/gupshup-admin.test.ts`, `tests/unit/messaging-provider.test.ts`, `tests/db/gupshup-provider.test.ts`.

**Interfaces**
- Consome: `officialPort`, `officialRules`, `gupshupCall`, `appToken`, `dropAppToken`.
- Produz:

```ts
export function gupshupTransport(cfg: { appId: string; token: () => Promise<string | null>; onUnauthorized: () => Promise<void> }, fetchImpl?: typeof fetch): OfficialTransport;
export function gupshupAdmin(cfg: { appId: string; token: string | null; markOff: () => Promise<void>; legacyEvolution?: { admin: WhatsAppAdmin; instance: string } }, fetchImpl?: typeof fetch): TenantWaAdmin;
// WaTenant ganha: gupshup: { appId: string; connectedAt: Date | null; disconnectedAt: Date | null } | null
```

- Envio: `POST /partner/app/{appId}/v3/message`, JSON da Cloud API, `Authorization: <token>`. Foto: `POST /partner/app/{appId}/media`, multipart `file` e `file_type=image/jpeg`, resposta `{ mediaId }`.
- Tradução dos erros:

| Resposta | Classe |
|---|---|
| sem token, 401, 403 | `MessagingOfflineError` (e `onUnauthorized` no 401) |
| 429 ou código 4001 | `MessagingTransientError`, `notSent = true` |
| código 1003 ou mensagem com "wallet balance" | `MessagingTransientError("wallet_empty", true)` e log `error` `gupshup_wallet_empty` |
| rede, tempo esgotado, 5xx | `MessagingTransientError`, `notSent = false` |
| demais 4xx | `MessagingRejectedError` com o código |

- `markOff` grava `disconnected_at`, `disconnect_reason = 'OWNER'` e apaga `app_token`. A linha fica, porque o `app_id` é necessário para reconectar; só a limpeza de 90 dias e a exclusão do salão a apagam.
- Conectado = `connected_at` preenchido e `disconnected_at` nulo. `isWhatsAppConnected` e `waConnectedSql` usam a mesma regra.
- `gupshupAdmin`: `state()` lê `GET /partner/app/{appId}/health` (`healthy === "true"` é `open`; 401 é `close`; o resto, `connecting`); `number()` lê `phone` de `GET /partner/app/{appId}/waba/info`; `disconnect()` remove a instância antiga da Evolution, chama `DELETE .../subscription` e depois `markOff()`. Sem token, só `markOff()`. Não chama `/onboarding/deregister`: a documentação diz que ele tira o número do WhatsApp, o que derrubaria o celular da dona.
- `loadHandoff` (`window.ts`) passa a valer para `isOfficial(provider)`. `suporte-ia/store.ts` considera a conta da Gupshup. Em `findings.ts` sai a exceção `wa_state_unsupported`.

- [ ] **Step 1: testes que falham**
  - texto na janela aberta: corpo `{ messaging_product: "whatsapp", recipient_type: "individual", to: "5511999990001", type: "text", text: { body } }` e id devolvido;
  - janela fechada: `sendText` recusa com `window_closed` sem chamar a rede; `sendNotice` sai como modelo `bubbly_lembrete`, `pt_BR`;
  - cada linha da tabela de erros; no 1003 a reserva fica `released` (teste de banco com `messagingForTenant`);
  - chave desligada, conta sem `connected_at` ou com `disconnected_at`: porta `null`;
  - salão `gupshup` com instância antiga da Evolution nunca envia por ela (já existe, continua);
  - `disconnect()` com 401 ainda grava `OWNER` e mantém o `app_id`; com 500 lança e o salão segue conectado; nenhuma chamada a `/deregister`;
  - `loadHandoff` de salão `gupshup` com janela fechada devolve o telefone.
- [ ] **Step 2:** rodar os quatro arquivos, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** os quatro arquivos, `tests/db/wa-usage.test.ts` e `pnpm typecheck`, PASS.
- [ ] **Step 5:** commit `feat(whatsapp): envio pela Gupshup`.

### Tarefa 4: recebimento, entregas e comprovante

**Files:** Create `src/features/messaging/gupshup-webhook.ts`, `src/app/api/whatsapp/gupshup/webhook/route.ts`. Modify `meta-webhook.ts`, `src/features/deposit-proofs/media.ts`, `src/features/retention/run.ts`. Test: `tests/unit/gupshup-webhook.test.ts`, `tests/unit/gupshup-media.test.ts`, `tests/db/gupshup-webhook-route.test.ts`.

**Interfaces**
- Produz:

```ts
export const SALON_HEADER = "x-bubbly-salon";   // tenant_id
export const SECRET_HEADER = "x-bubbly-secret"; // segredo do salão
/** Confere o segredo antes de o corpo ser lido. */
export function authGupshup(headers: Headers): Promise<{ tenantId: string; appId: string } | null>;
/** Pares wamid/gs_id que vierem em `statuses`. */
export function idPairs(body: unknown): { wamid: string; gsId: string }[];
export function saveIdPairs(tenantId: string, pairs: { wamid: string; gsId: string }[]): Promise<void>;
export function gsIdOf(tenantId: string, wamid: string): Promise<string | null>;
/** `ref` é o endereço recebido no evento ou, sem ele, o id da mídia. */
export function fetchGupshupMedia(cfg: { appId: string; token: string }, ref: string, fetchImpl?: typeof fetch): Promise<ProofFile | null>;
```

- `parseMetaWebhook`: em `statuses`, `externalId` passa a ser `gs_id ?? id`; em foto e PDF, `attachment.externalId` passa a ser `url ?? id`. A Meta não manda `gs_id` nem `url` nesses eventos.
- Rota, nesta ordem: chave geral desligada = 200; `authGupshup` = 401 se falhar (cabeçalho ausente, salão que não é uuid, segredo errado, sempre em tempo constante); JSON inválido = 200; `gs_app_id` diferente do `appId` do salão = 401; grava os pares; troca `quotedId` por `gsIdOf(...) ?? quotedId`; `applyMetaEvents(..., "gupshup")`; `applyDeliveries`; `handleInbound`, como na rota da Meta. Eventos desconhecidos (`set-callback`, `connectivity-check`, `billing-event`) = 200. Erro inesperado = 500, para reenviarem.
- Eventos de conta: só valem se o `wabaId` for o do salão autenticado.
- Mídia: endereço só `https`, host exatamente `filemanager.gupshup.io`, sem usuário nem senha, `redirect: "error"`, sem token e limite `MAX_PROOF_BYTES`. Id: `GET /partner/app/{appId}/media/{id}` com token. Qualquer falha devolve `null`.
- Retenção: apaga de `whatsapp_gupshup_ids` o que tem mais de 90 dias.

- [ ] **Step 1: testes que falham**
  - sem cabeçalho, segredo errado e segredo de A com `gs_app_id` de B: 401 e nenhuma linha em `messages`;
  - mensagem de texto vira conversa do salão; o mesmo evento duas vezes grava uma só;
  - envio gravado com `gs-1`; chega `delivered` com `gs_id: "gs-1"` e `id: "wamid.1"`: a mensagem fica `delivered`; resposta "1" citando `wamid.1` confirma o horário daquele lembrete, com dois lembretes abertos;
  - `failed` só com `gs_id`, enviado duas vezes: `wa_usage` fica `released` e o saldo volta uma vez;
  - eco `smb_message_echoes` entra como mensagem da dona;
  - mídia: `http`, `filemanager.gupshup.io.evil.com`, redirecionamento e arquivo de 8 MB + 1 devolvem `null`; endereço válido não leva cabeçalho `Authorization`;
  - `PARTNER_REMOVED` marca a conta como desconectada.
- [ ] **Step 2:** rodar os três arquivos, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** os três, mais `tests/unit/meta-webhook.test.ts`, `tests/unit/meta-webhook-route.test.ts` e `tests/unit/meta-media.test.ts`, PASS.
- [ ] **Step 5:** commit `feat(whatsapp): recebimento pela Gupshup`.

### Tarefa 5: modelos e código do agendamento online

**Files:** Create `src/features/messaging/gupshup-templates.ts`. Modify `notice.ts`, `templates.ts`, `meta-templates.ts`, `official-port.ts`, `src/features/public-booking/{otp,book,public,settings}.ts`. Test: `tests/unit/gupshup-templates.test.ts`, `tests/unit/meta-templates.test.ts`, `tests/unit/meta.test.ts`, `tests/db/public-otp.test.ts`, `tests/db/gupshup-templates.test.ts`.

**Interfaces**
- `TemplateKey` ganha `"codigo"`, com `TEMPLATE_VARS.codigo = ["codigo"]`. `TemplateDef.category` ganha `"AUTHENTICATION"`. Catálogo: rótulo "Código do agendamento online", corpo `{{1}} is your verification code.` (a Meta fixa e traduz o texto), exemplo `123456`. Fica fora de `UTILITY_KEYS`. No saldo pesa 1, pela regra que já existe.
- Envio do `codigo`: além do corpo, o componente `{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: codigo }] }`.
- Produz:

```ts
export function gupshupTemplateForm(k: TemplateKey): Record<string, string>;
export function submitGupshupTemplates(tenantId: string, a: { appId: string; token: string }, fetchImpl?: typeof fetch): Promise<void>;
export function syncGupshupTemplates(tenantId: string, a: { appId: string; token: string }, fetchImpl?: typeof fetch): Promise<void>;
```

- Criação: `POST /partner/app/{appId}/templates`, form `elementName`, `languageCode=pt_BR`, `category`, `templateType=TEXT`, `vertical=<rótulo>`, `content`, `example=<corpo preenchido>`, `enableSample=true`, `allowTemplateCategoryChange=false`, `buttons=[{"type":"QUICK_REPLY","text":...}]` quando houver. No `codigo`: `buttons=[{"type":"OTP","otp_type":"COPY_CODE","text":"Copiar código"}]`, `addSecurityRecommendation=true`, `codeExpirationMinutes=10`. O limite é de 10 por minuto e o catálogo tem 11: no 429, parar e deixar o resto para o worker.
- Leitura: `GET /partner/app/{appId}/template/list?pageNo=1&pageSize=100`, até vir página incompleta. A lista não traz o motivo da recusa; ele chega pelo webhook e não é apagado pela leitura.
- `meta-templates.ts`: `templatePayload("codigo")` usa `BODY` com `add_security_recommendation`, `FOOTER` com `code_expiration_minutes: 10` e botão `OTP`/`COPY_CODE`.
- Agendamento online: `otp.ts`, `book.ts` e `settings.ts` deixam de olhar `whatsappInstance` e usam `waConnectedSql`, exposto por `tenantBySlug` como `whatsappConnected: boolean`. O envio usa `sendNotice` com o mesmo texto de hoje e o modelo `codigo`. `MessagingQuotaError` no envio devolve `WHATSAPP_OFF`, que a página já trata com a tela de agendamento indisponível e o pedido para chamar o salão.

- [ ] **Step 1: testes que falham**
  - formulário de `lembrete` (três botões, exemplo sem `{{`) e de `codigo`;
  - 429 no terceiro modelo: dois gravados, sem exceção, e a próxima chamada cria só os que faltam;
  - duas páginas na leitura; modelo fora do catálogo é ignorado; motivo de recusa gravado antes continua;
  - `codigo` na janela fechada envia corpo e botão com o mesmo código;
  - salão `gupshup` conectado e sem instância da Evolution recebe o pedido de código; sem saldo devolve `WHATSAPP_OFF`; o texto na Evolution continua idêntico.
- [ ] **Step 2:** rodar os cinco arquivos, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** os cinco, mais `tests/db/official-view.test.ts` e os testes de agendamento online, PASS.
- [ ] **Step 5:** commit `feat(whatsapp): modelos na Gupshup e código do agendamento pelo oficial`.

### Tarefa 6: worker e alertas do dono

**Files:** Create `src/features/messaging/gupshup-sync.ts`, `src/features/messaging/gupshup-watch.ts`. Modify `src/worker/index.ts`, `src/features/admin/alerts-text.ts`. Test: `tests/db/gupshup-sync.test.ts`, `tests/unit/gupshup-watch.test.ts`.

**Interfaces**

```ts
export function runGupshupSync(push: PushPort | null, now: Date, fetchImpl?: typeof fetch): Promise<{ checked: number; failed: number }>;
export type GupshupAlert = { kind: "token"; daysLeft: number } | { kind: "wallet"; usd: number };
export function gupshupAlert(a: GupshupAlert): PushPayload;
/** Diário. Avisa com 14, 7 e 2 dias, e todo dia a partir daí. */
export function tokenAlert(expiresAt: Date | null, now: Date): GupshupAlert | null;
/** De hora em hora. Avisa abaixo de US$ 20, no máximo uma vez a cada 24h por processo. */
export function createWalletWatch(deps: { balance: () => Promise<number | null>; notify: (a: GupshupAlert) => Promise<boolean> }): (now: Date) => Promise<void>;
```

- `runGupshupSync` roda no minuto 45 de cada hora, só com a chave ligada: para cada salão conectado, qualidade (`GET /waba/info`, `phoneQuality`), criação dos modelos que faltam, leitura e `notifyTemplatesDone(..., "gupshup")`. Falha de um salão não para os outros. 401 chama `dropAppToken`, sem desconectar: o token geral vencido derrubaria todos de uma vez. `accountStatus = "BANNED"` chama `markDisconnected`.
- Saldo da carteira: `GET /partner/app/{appId}/wallet/balance` do primeiro salão conectado, `walletResponse.currentBalance`. Responde à pergunta 8 do §9.
- `whatsappConfigured()` também vale com a Gupshup ligada; senão lembretes e aniversários seriam pulados sem a Evolution.
- Avisos por `notifyOwner`, prioridade alta, sem nome de salão.

- [ ] **Step 1: testes que falham:** 15 dias não avisa; 14, 7, 2, 1 e vencido avisam; token ilegível avisa como vencido; US$ 20,00 não avisa e 19,99 avisa; duas rodadas seguidas avisam uma vez; aviso que falhou é tentado na próxima; dois salões, o primeiro com erro 500, e o segundo é conferido; 401 não desconecta.
- [ ] **Step 2:** rodar os dois arquivos, FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** os dois e `pnpm typecheck`, PASS.
- [ ] **Step 5:** commit `feat(whatsapp): conferência da Gupshup e alertas de saldo e token`.

### Tarefa 7: conectar e desconectar

**Só começa com a resposta da Gupshup** de que podemos usar `/partner/tpp/app`. Se a resposta for o link deles, reescrever esta tarefa antes de executar.

**Files:** Create `src/features/whatsapp/gupshup-connect.ts`. Modify `src/features/whatsapp/{official,meta-actions,meta-connect,OfficialCard}.ts(x)`, `.env.example`, `docs/CONFIGURACAO.md`, `docs/modulos/whatsapp.md`, `docs/modulos/whatsapp/envio.md`, `docs/decisoes/whatsapp-oficial-empresa.md`. Create `docs/modulos/whatsapp/oficial-gupshup.md`. Test: `tests/db/gupshup-connect.test.ts`, `tests/unit/meta-actions.test.ts`, `tests/db/official-view.test.ts`.

**Interfaces**

```ts
export function connectGupshup(tenantId: string, input: ConnectInput, deps?: { fetchImpl?: typeof fetch; env?: Env }): Promise<ConnectResult>;
export function gupshupEnabled(env?: Env): boolean; // chave, GUPSHUP_PARTNER_TOKEN, META_ES_SOLUTION_ID e BETTER_AUTH_URL
```

- `connectOfficial` usa a Gupshup quando `gupshupEnabled()`; senão, a Meta. Salão `gupshup` pode reconectar, mas nunca volta para a Meta. `usesOfficialWhatsApp` e `signup` valem com qualquer uma das duas chaves.
- Passos, nesta ordem:
  1. trocar o `code` e escolher o número com `choosePhone` (exportado de `meta-connect.ts`). O token da Meta é usado só aqui e não é guardado. Não chamar `/register` nem `/subscribed_apps`;
  2. recusar número que já é de outro salão, nas duas tabelas (`number_in_use`);
  3. se o salão já tem conta com o mesmo `phone_number_id`, reaproveitar o `app_id`; senão `POST /partner/tpp/app`, form `name=bubbly<uuid do salão sem hífens><6 últimos dígitos do phone_number_id>` (o nome é único lá; trocar de número cria outro app), `wabaId`, `phone` só com dígitos;
  4. gravar a conta com segredo novo (32 bytes aleatórios) e `connected_at` nulo: o teste de endereço da Gupshup chega durante o passo 5;
  5. apagar as inscrições antigas e criar `POST /partner/app/{appId}/subscription`, `version=3`, `tag=bubbly`, `modes=MESSAGE,SENT,DELIVERED,READ,FAILED,TEMPLATE,ACCOUNT,COEXISTENCE`, `url=<BETTER_AUTH_URL>/api/whatsapp/gupshup/webhook`, `meta` com os dois cabeçalhos;
  6. numa transação: `connected_at`, `whatsapp_provider = 'gupshup'` e, vindo da Evolution, `birthday_auto_send = false`;
  7. sem desfazer a conexão se falhar: modelos e, se o número está no app do celular, `POST /partner/app/{appId}/coex/sync` com `smb_app_state_sync` e `history`.
- `GupshupError` até o passo 5 devolve `not_finished`, e o provedor do salão não muda.
- `loadOfficialView` lê a conta de `accountTable(provider)`; desconexão `OWNER` aparece como `off`, não como queda.
- `disconnectOfficial` aceita os dois provedores. O salão continua `gupshup`, para o saldo comprado valer ao reconectar.

- [ ] **Step 1: testes que falham:** conexão completa (provedor, segredo cifrado, cabeçalhos em `meta`); inscrição com erro 500 deixa o salão na Evolution e enviando por ela, e a segunda tentativa não chama `/tpp/app`; número de outro salão recusado nas duas tabelas; chave desligada usa a Meta; salão `gupshup` com a chave desligada recebe `NOT_ALLOWED`; o token da Meta não está em nenhuma coluna; sincronização com erro não desfaz a conexão; desconectar mostra `off`, e reconectar o mesmo número reaproveita o `app_id` e mantém o saldo.
- [ ] **Step 2:** rodar os três arquivos, FAIL.
- [ ] **Step 3:** implementar e escrever a documentação, com o passo a passo de troca do token geral a cada 60 dias.
- [ ] **Step 4:** os três, a suíte inteira, `pnpm lint` e `pnpm typecheck`, PASS. Conferir o cartão em 390, 768 e 1280 px.
- [ ] **Step 5:** commit `feat(whatsapp): conectar o salão pela Gupshup`.

### Tarefa 8: teste real, com o Fernando

Depende de: conta Partner aprovada, solução ativa na Meta, carteira com saldo, migration em produção e OK para ligar a chave. Usar um salão nosso e um número que não seja o de suporte.

- [ ] Conectar pelo Ajustes e conferir o evento de ativação.
- [ ] Um envio de cada tipo: anotar o `messages[].id`, o `gs_id` e o `wamid`, e o formato do cabeçalho que funcionou. Corrigir as suposições 1 a 4 se alguma falhar, com teste.
- [ ] Lembrete respondido com citação, foto de comprovante, resposta pelo app do celular e código do agendamento online.
- [ ] Estourar o limite (plano simulado no admin), comprar um pacote e ver o envio voltar.
- [ ] Comparar o custo de 10 mensagens no `GET /usage` com o §3 do desenho.
- [ ] Desconectar e reconectar.

## Entrega

Tarefas 1 a 6 num PR rascunho, com a chave desligada. Tarefa 7 em outro. Merge, migration em produção e ativação dependem de OK do Fernando.
