# WhatsApp oficial (Meta) no Empresa: parte 1, servidor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar o servidor do Bubbly enviar e receber pela Meta Cloud API para salões com `whatsapp_provider='meta'`, sem mudar nada para os salões na Evolution.

**Architecture:** O provedor é escolhido por salão (coluna nova). Uma função `messagingForTenant` devolve a porta certa; a porta ganha `sendNotice`, e o adaptador Meta decide sozinho entre texto (janela de 24h aberta) e modelo aprovado. Um webhook novo, validado por `X-Hub-Signature-256`, traduz o formato da Meta para os tipos que `handleInbound` e `applyDeliveries` já usam, agora indexados por `tenantId`.

**Tech Stack:** Next.js (route handlers), Drizzle + PostgreSQL (migrations SQL em `src/db/migrations`), Vitest, `fetch` injetável, cifra `better-auth/crypto` (`features/google/token-crypto.ts`).

**Spec:** `docs/decisoes/whatsapp-oficial-empresa.md` (D1 revista em 09/12: Bubbly paga via multi-parceiro com a Gupshup).

**Fora deste plano (plano 2, depois das pranchas):** Embedded Signup, criação dos modelos na WABA, tela de conexão, convite na conversa manual com janela fechada, aviso na tela de Mensagens e teste ponta a ponta com o número de teste da Meta (spec §6, itens 4 a 6). Este plano entrega o servidor pronto, testado com `fetch` falso; a conta Meta de um salão entra pelo plano 2.

## Global Constraints

- Base: branch nova a partir de `origin/main` atual (`git switch -c feat/whatsapp-meta-servidor origin/main`). Nunca a partir de `feat/conexoes-avatar-sobrepostos`.
- Nada do Empresa vai para a `main` antes de validar tudo local; migration em produção só com OK do Fernando.
- Migration: próximo número livre no momento da execução (era `0128`; ficou `0131` porque o PR 414 usa 0128 e 0129 e o PR 419 usa 0130), um arquivo só.
- Refatoração e mudança de comportamento em commits separados (Tarefas 2 e 3 são refatoração pura).
- O Bolha (`/api/whatsapp/bolha`) continua em `messagingForInstance` + Evolution, sem passar pelo provedor por salão.
- Variáveis só no servidor: `META_APP_ID`, `META_APP_SECRET`, `META_ES_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `META_GRAPH_VERSION`, `WHATSAPP_META_ENABLED`.
- Token e PIN da Meta sempre cifrados com `writeToken`/`readToken`; nunca em log. Log de falha usa `sendFailReason` (sem telefone nem texto).
- Mesmo timeout de envio da Evolution (`SEND_TIMEOUT_MS = 10_000`); mídia com o mesmo limite `MAX_PROOF_BYTES` (8 MB).
- Limites atuais continuam (silêncio 21h–6h, 3 automáticas por cliente em 24h, SAIR): nenhuma tarefa mexe neles.
- Comandos de verificação: `npx vitest run <arquivo>`, `npm run typecheck`, `npm run lint`.

## Review Focus

1. **Salão Evolution não muda nada.** Depois das Tarefas 2–3, toda rodada do worker e todo webhook da Evolution se comportam como antes. Teste: Tarefa 2 roda a suíte inteira sem mudar nenhum teste existente além da assinatura `portFor`.
2. **Janela fecha entre a decisão e o envio (erro 131047).** Espera-se 1 reenvio como modelo, nunca um laço. Teste na Tarefa 6.
3. **Webhook Meta com assinatura errada, ausente ou corpo alterado.** Espera-se 401 sem `JSON.parse` e sem tocar o banco. Teste na Tarefa 8.
4. **`phone_number_id` desconhecido no webhook** (salão desconectado, conta apagada). Espera-se 200 ignorado, sem erro e sem reenvio da Meta. Teste na Tarefa 8.
5. **Aviso de preço alterado (`services/actions` `applyServicePrice`) não tem modelo na spec.** Na Meta, com janela fechada, sai como `sendText` e falha com `window_closed`: a cliente não é avisada e a conta de `notified` não sobe. Teste na Tarefa 5 fixa esse comportamento; criar um modelo `preco_alterado` fica como pergunta para o Fernando no plano 2.

---

### Task 1: Migration e schema do provedor

**Files:**
- Create: `src/db/migrations/0131_whatsapp_meta.sql`
- Modify: `src/db/schema.ts` (tabela `tenants`, nova `whatsappMetaAccounts`, `clients.waOptinAt`)
- Modify: `src/features/billing/purge.ts` (só conferir: a tabela nova não entra em `KEEP_TABLES`; ajustar a ordem de FK se a lista for explícita)
- Test: `src/features/billing/purge.test.ts` (ou o teste existente da ordem de purge)

**Interfaces:**
- Produces: colunas `tenants.whatsapp_provider` (`'evolution' | 'meta'`, default `'evolution'`), `clients.wa_optin_at`; tabela `whatsapp_meta_accounts` com `tenant_id` (pk, fk on delete cascade), `waba_id`, `phone_number_id` (unique not null), `display_phone`, `access_token` (not null, cifrado), `register_pin` (cifrado), `quality`, `connected_at`, `templates_synced_at`. Drizzle: `tenants.whatsappProvider`, `whatsappMetaAccounts`, `clients.waOptinAt`.

Por que antes da refatoração (a spec põe a migration no item 2): a coluna é aditiva e sem efeito, e assim a Tarefa 2 já lê o provedor de verdade em vez de um valor fixo que seria trocado depois.

- [ ] **Step 1:** Teste falhando: a lista de tabelas esvaziadas pelo purge inclui `whatsapp_meta_accounts` e `KEEP_TABLES` não.
- [ ] **Step 2:** `npx vitest run src/features/billing/purge.test.ts` → FAIL.
- [ ] **Step 3:** Escrever a migration (check `whatsapp_provider in ('evolution','meta')`; RLS e política iguais às outras tabelas com `tenant_id`, com `(select ...)` no padrão já usado nas migrations recentes) e o schema Drizzle.
- [ ] **Step 4:** Aplicar no banco local (`bubbly-local-db`, porta 5451) e rodar o teste → PASS; `npm run typecheck` → sem erros.
- [ ] **Step 5:** Commit `feat(whatsapp): coluna de provedor e contas da Meta por salão`.

### Task 2: `messagingForTenant` e "WhatsApp conectado" (refatoração, só Evolution)

**Files:**
- Create: `src/features/messaging/provider.ts`, `src/features/messaging/provider.test.ts`
- Modify (troca de `messagingForInstance(t.instance)` por `messagingForTenant(wa)`): `appointments/actions.ts`, `deposit-proofs/actions.ts`, `messaging/actions.ts`, `messaging/appointment-messages.ts`, `messaging/booking-send.ts`, `messaging/pay-instructions.ts`, `payments/charge-actions.ts`, `payments/notify.ts`, `payments/scheduled-link.ts`, `services/actions.ts`
- Modify (`portFor(instance)` → `portFor(tenant)`): `reminders/run.ts`, `clients/birthday-run.ts`, `wallet/package-nudge.ts`, `worker/index.ts`
- Modify (filtro "tem WhatsApp" e leitura da coluna): `reminders/run.ts`, `clients/birthday-run.ts`, `wallet/package-nudge.ts`, `shell/status.ts`, `admin/alerts`, `admin/usage`, `perfil`, `primeiro-acesso` (os 25 usos de `whatsappInstance` fora do schema; `git grep -n whatsappInstance -- src`)

**Interfaces:**
- Consumes: Task 1 (`tenants.whatsappProvider`, `whatsappMetaAccounts`).
- Produces, em `provider.ts`:
  - `type WaTenant = { id: string; provider: "evolution" | "meta"; instance: string | null; meta: { phoneNumberId: string; accessToken: string /* cifrado */ } | null }`
  - `loadWaTenant(db: Db | Tx, tenantId: string): Promise<WaTenant | null>` (um `select` com `left join` em `whatsapp_meta_accounts`)
  - `loadWaTenants(db, where): Promise<WaTenant[]>` para o worker (mesmo join, os filtros de hoje: `readOnlySince is null and closedAt is null`)
  - `isWhatsAppConnected(t: WaTenant): boolean`
  - `waConnectedSql: SQL` (mesma regra em SQL, para os `where` de listas e contagens)
  - `messagingForTenant(t: WaTenant, env = process.env): Promise<MessagingPort | null>` — nesta tarefa: `evolution` → `messagingForInstance(t.instance)`; `meta` → `null` (a Tarefa 7 liga). Assíncrona já agora porque a Meta precisa decifrar o token.
  - `runReminders`, `runBirthdays`, `runPackageNudges` passam a receber `portFor: (t: WaTenant) => Promise<MessagingPort | null>`.

- [ ] **Step 1:** Testes falhando em `provider.test.ts`: `isWhatsAppConnected` → `evolution`+instância = true, `evolution` sem instância = false, `meta` com `meta` = true, `meta` sem conta = false; `messagingForTenant` com `evolution` e env da Evolution devolve porta; sem env devolve `null`; `meta` devolve `null`.
- [ ] **Step 2:** Rodar → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `provider.ts` e trocar os pontos listados. Onde hoje há `select({ instance: tenants.whatsappInstance })` + `messagingForInstance`, passa a ser `loadWaTenant` + `messagingForTenant`.
- [ ] **Step 4:** Mover o guard do worker: hoje só roda lembretes/aniversário/pacotes com `EVOLUTION_URL`/`EVOLUTION_API_KEY`; passa a rodar se Evolution **ou** `WHATSAPP_META_ENABLED==="1"`, e cada salão sem porta é pulado (já é assim no laço).
- [ ] **Step 5:** Teste do Bolha: `bolha/route` continua importando `messagingForInstance` (teste que lê o módulo e confere que não importa `provider`), mais o teste já existente do Bolha passando.
- [ ] **Step 6:** `npx vitest run` (suíte inteira) → PASS sem alterar asserções de testes existentes, só a forma de `portFor`. `npm run typecheck && npm run lint` → limpos.
- [ ] **Step 7:** Commit `refactor(whatsapp): porta escolhida por salão (só Evolution por enquanto)`.

### Task 3: Recebimento indexado por `tenantId` e `adminForTenant` (refatoração)

**Files:**
- Modify: `messaging/replies.ts` (`InboundText.instance` → `tenantId`), `messaging/delivery.ts` (`DeliveryUpdate.instance` → `tenantId`), `messaging/inbound.ts` (deixa de achar o salão por `whatsapp_instance`; `portFor(tenantId)`), `deposit-proofs/core.ts` e `deposit-proofs/media.ts` (`fetchMedia(tenantId, id)`), `app/api/whatsapp/webhook/route.ts`
- Modify: `provider.ts` (+ `tenantIdByInstance`, `adminForTenant`), `shell/status.ts`, `admin/alerts`, `billing/closure-run.ts`, `salon/whatsapp-phone.ts`, `billing/purge.ts`, `salon/delete-account`
- Test: testes existentes de `inbound`, `delivery`, `deposit-proofs` e `webhook` ajustados à chave nova; `provider.test.ts`

**Interfaces:**
- Produces:
  - `tenantIdByInstance(instance: string): Promise<string | null>` — a rota da Evolution traduz uma vez na entrada; instância desconhecida = 200 ignorado (como hoje).
  - `InboundDeps.portFor: (tenantId: string) => Promise<MessagingPort | null>` (a rota monta com `loadWaTenant` + `messagingForTenant`).
  - `parseUpsert(body, tenantId)` e `parseDeliveryUpdate(body, tenantId)` recebem o `tenantId` já resolvido.
  - `interface TenantWaAdmin { state(): Promise<WaState>; number(): Promise<string | null>; disconnect(): Promise<void> }` e `adminForTenant(t: WaTenant, env = process.env): TenantWaAdmin | null` (Evolution: `adminFromEnv()` amarrado à instância, `disconnect` = `remove`; Meta: `null` até a Tarefa 7).
  - `whatsapp/actions` (pareamento) e `repointWebhooks` do worker continuam em `adminFromEnv`: são só da Evolution.

- [ ] **Step 1:** Ajustar os testes de `inbound`/`delivery`/`webhook` para a chave `tenantId` e adicionar: webhook da Evolution com instância sem salão → 200 `ignored`.
- [ ] **Step 2:** Rodar → FAIL (tipos/assinaturas).
- [ ] **Step 3:** Implementar a troca de chave e `adminForTenant`; purge e exclusão de conta chamam `adminForTenant(wa)?.disconnect()`.
- [ ] **Step 4:** `npx vitest run` → PASS; typecheck e lint limpos.
- [ ] **Step 5:** Commit `refactor(whatsapp): recebimento e administração por salão`.

### Task 4: Janela de 24h

**Files:**
- Create: `src/features/messaging/window.ts`, `window.test.ts`

**Interfaces:**
- Produces: `WINDOW_MS = 24 * 60 * 60 * 1000`; `isWindowOpen(lastInboundAt: Date | null, now: Date): boolean`; `lastInboundAt(tx: Tx, tenantId: string, phoneE164: string): Promise<Date | null>` (maior `messages.created_at` com `direction='in'` da cliente com esse telefone no salão).

- [ ] **Step 1:** Testes: `null` → false; 23h59 atrás → true; exatamente 24h → false; e um teste de banco: mensagem `out` recente não abre a janela, `in` de 2h atrás abre, `in` de outro salão não conta.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Medir com `explain` no banco local; índice só se a consulta não usar um existente (anotar o resultado no commit).
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(whatsapp): janela de 24h pela última mensagem recebida`.

### Task 5: `sendNotice` na porta e nos avisos do salão

**Files:**
- Modify: `messaging/port.ts`, `messaging/evolution.ts`, `messaging/send.ts`
- Create: `messaging/notice.ts`, `notice.test.ts`
- Modify (cada envio iniciado pelo salão, chave ao lado):

| Arquivo | Chave |
|---|---|
| `reminders/core.ts`, `reminders/nudge.ts`, `appointment-messages.ts` (`sendConfirmRequestNow`) | `lembrete` |
| `booking-send.ts`, `appointment-messages.ts` (agendamento) | `agendamento_confirmado` |
| `reschedule-send.ts`, `appointment-messages.ts` (remarcação) | `remarcacao` |
| `cancel-send.ts`, `appointment-messages.ts` (cancelamento) | `cancelamento` |
| `pay-instructions.ts`, `charge-actions.ts`, `scheduled-link.ts` (link e código) | `cobranca` |
| `scheduled-link.ts` (link vencido), `payments/unpaid-warning.ts` | `link_vencido` |
| `deposit-send.ts` | `pagamento_recebido` |
| `clients/birthday-run.ts` | `aniversario` |
| `wallet/package-nudge.ts` | `pacote` |

Ficam em `sendText`: `inbound.ts`, `pending.ts`, `deposit-proofs/core.ts` (respostas a mensagem da cliente), `messaging/actions.ts` (conversa manual), `services/actions.ts` (preço alterado, ver Review Focus 5) e o Bolha.

**Interfaces:**
- Produces:
  - `type TemplateKey = "lembrete" | "agendamento_confirmado" | "remarcacao" | "cancelamento" | "cobranca" | "link_vencido" | "pacote" | "pagamento_recebido" | "convite_conversa" | "aniversario"`
  - `TEMPLATE_VARS: Record<TemplateKey, readonly string[]>` com a ordem da spec §4.5 (ex.: `lembrete: ["nome","data","hora","servico","salao"]`, `cobranca: ["nome","valor","link"]`).
  - `type Notice = { kind: TemplateKey; vars: Record<string, string>; text: string }`
  - `MessagingPort.sendNotice(toE164: string, notice: Notice): Promise<{ id: string | null }>` (obrigatório; Evolution = `sendText(to, notice.text)`).
  - `sendNoticeDirect(port, phoneE164, notice): Promise<ActionResult<{ id: string | null }>>` em `send.ts`, com a mesma tradução de erros de `sendDirect`.

- [ ] **Step 1:** Testes: `evolutionMessaging(...).sendNotice` faz o mesmo `POST sendText` com `notice.text` (fetch falso); `assertNoticeVars(notice)` lança se faltar variável de `TEMPLATE_VARS[kind]`; e um teste por chave da tabela acima conferindo que o arquivo monta `vars` completas (pelo menos `reminders/core` e `birthday-run`, que têm testes com porta falsa hoje). Teste do Review Focus 5: `applyServicePrice` com porta cujo `sendText` lança `MessagingRejectedError("window_closed")` → `notified` = 0 e nenhuma mensagem gravada.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar e trocar os envios da tabela. Portas falsas dos testes existentes ganham `sendNotice` delegando a `sendText` (helper `fakePort` se ainda não existir um compartilhado).
- [ ] **Step 4:** `npx vitest run` → PASS; typecheck e lint limpos.
- [ ] **Step 5:** Commit `feat(whatsapp): avisos do salão saem por sendNotice`.

### Task 6: Adaptador Meta (`meta.ts`)

**Files:**
- Create: `src/features/messaging/meta.ts`, `meta.test.ts`

**Interfaces:**
- Consumes: `Notice`, `TEMPLATE_VARS` (Task 5); erros de `port.ts`; `SEND_TIMEOUT_MS`.
- Produces: `metaMessaging(cfg: { graphVersion: string; phoneNumberId: string; accessToken: string; windowOpen: (toE164: string) => Promise<boolean> }, fetchImpl: typeof fetch = fetch): MessagingPort`.
  - `POST https://graph.facebook.com/{graphVersion}/{phoneNumberId}/messages`, `Authorization: Bearer`, `messaging_product: "whatsapp"`, `to` só dígitos; não-E.164 → `Rejected("not_e164")`.
  - Texto: `{ type: "text", text: { body } }`. Modelo: `{ type: "template", template: { name: kind, language: { code: "pt_BR" }, components: [{ type: "body", parameters: vars na ordem de TEMPLATE_VARS[kind] como { type: "text", text } }] } }`.
  - `sendText` com janela fechada → `Rejected("window_closed")` sem chamar a API.
  - `sendNotice`: janela aberta → texto; fechada → modelo; resposta com `error.code === 131047` num envio de texto → 1 reenvio como modelo.
  - Erros: 401 ou `error.code === 190` → `Offline`; `error.code === 131026` ou 400 de número → `Rejected`; 429/5xx/rede/timeout → `Transient`. Devolve `{ id: messages[0].id }` (o `wamid`).

- [ ] **Step 1:** Testes com `fetch` falso: URL, cabeçalho e corpo do texto; corpo do modelo com parâmetros na ordem certa; `sendText` com janela fechada não chama `fetch`; 131047 → 2 chamadas, a 2ª é modelo; 131047 duas vezes → `Rejected`, sem 3ª chamada; 401, 190, 131026, 429, 503, timeout → classe de erro certa; `wamid` devolvido.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar → PASS.
- [ ] **Step 5:** Commit `feat(whatsapp): adaptador da Meta Cloud API`.

### Task 7: Ligar a Meta no provedor e no encerramento

**Files:**
- Modify: `provider.ts`, `provider.test.ts`
- Create: `src/features/messaging/meta-admin.ts`, `meta-admin.test.ts`

**Interfaces:**
- Consumes: `metaMessaging` (Task 6), `lastInboundAt`/`isWindowOpen` (Task 4), `readToken` (`google/token-crypto`).
- Produces:
  - `messagingForTenant` com `provider='meta'` e conta: `WHATSAPP_META_ENABLED==="1"` e `META_GRAPH_VERSION` presentes, decifra o token e monta `metaMessaging` com `windowOpen = (to) => withTenant(t.id, tx => lastInboundAt(tx, t.id, to)).then(d => isWindowOpen(d, new Date()))`. Flag desligada → `null`.
  - `metaAdmin(cfg: { graphVersion; wabaId; phoneNumberId; accessToken }, fetchImpl): TenantWaAdmin` — `state`: `GET /{phoneNumberId}?fields=status` (`CONNECTED` → `"open"`, 401/190 → `"close"`, outro → `"connecting"`); `number`: `display_phone` normalizado para E.164; `disconnect`: `DELETE /{wabaId}/subscribed_apps` (404 conta como feito) e apagar a linha de `whatsapp_meta_accounts`.
  - `adminForTenant` com `meta` devolve `metaAdmin`.

- [ ] **Step 1:** Testes: flag desligada → `null`; flag ligada → porta que, com janela fechada (mensagem `in` de 25h atrás), manda modelo; `metaAdmin.state` para `CONNECTED`, 401 e outro; `disconnect` com 404 não lança e apaga a linha; purge de um salão Meta chama `disconnect` e deixa `whatsapp_meta_accounts` vazia.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar (sem `waba_id` na `WaTenant` hoje: incluir no `select` de `loadWaTenant`).
- [ ] **Step 4:** Rodar → PASS; suíte inteira, typecheck e lint limpos.
- [ ] **Step 5:** Commit `feat(whatsapp): salão na Meta envia e desconecta`.

### Task 8: Webhook da Meta

**Files:**
- Create: `src/app/api/whatsapp/meta/webhook/route.ts`, `src/features/messaging/meta-webhook.ts`, `meta-webhook.test.ts`
- Modify: `src/features/deposit-proofs/media.ts` (`fetchMedia` por provedor)

**Interfaces:**
- Consumes: `handleInbound`, `applyDeliveries`, `InboundText`/`DeliveryUpdate` com `tenantId` (Task 3), `messagingForTenant` (Task 7).
- Produces:
  - `verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean` (HMAC-SHA256, comparação com `timingSafeEqual`, prefixo `sha256=`).
  - `parseMetaWebhook(body: unknown, tenantIdFor: (phoneNumberId: string) => Promise<string | null>): Promise<{ inbound: InboundText[]; deliveries: DeliveryUpdate[] }>` — `messages[]` texto → `InboundText` (`context.id` → `quotedId`; `image`/`document` PDF → `attachment` com o `media_id` como `externalId`); `type: "button"` (`button.text`) e `interactive.button_reply` → o texto da opção mapeado para `"1" | "2" | "3"` por título (`Confirmar`→`1`, `Remarcar`→`2`, `Cancelar`→`3`); `statuses[]` `sent|delivered|read|failed` → `DeliveryUpdate` pelo `id` (wamid).
  - `GET`: `hub.mode==="subscribe"` e `hub.verify_token===META_WEBHOOK_VERIFY_TOKEN` → 200 com `hub.challenge`; senão 403.
  - `POST`: `await req.text()` → assinatura inválida = 401 antes do `JSON.parse`; trata entregas e mensagens; 200 rápido; 500 só em falha real.
  - `fetchMedia(tenantId, mediaId)`: salão Meta → `GET /{mediaId}` (URL), depois `GET url` com `Bearer`, recusando acima de `MAX_PROOF_BYTES`; salão Evolution → como hoje.

- [ ] **Step 1:** Testes: assinatura certa/errada/ausente/corpo alterado; GET com token certo e errado; texto simples, resposta citada, botão "Remarcar" → `"2"`, imagem → `attachment`; status `read` → `DeliveryUpdate`; `phone_number_id` desconhecido → nada processado e 200 (Review Focus 4); POST com assinatura inválida não chama `tenantIdFor` (Review Focus 3); mídia acima de 8 MB → `null`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar → PASS; suíte inteira, typecheck e lint limpos.
- [ ] **Step 5:** Commit `feat(whatsapp): webhook da Meta`.

### Task 9: Verificação final

- [ ] **Step 1:** `npx vitest run`, `npm run typecheck`, `npm run lint` → tudo limpo (colar a saída no PR).
- [ ] **Step 2:** Subir local com `WHATSAPP_META_ENABLED` desligado e conferir que um salão Evolution do seed manda lembrete e recebe resposta como antes (worker + webhook local).
- [ ] **Step 3:** Push da branch e PR em rascunho, com a migration marcada "não aplicar em produção sem OK".
