# WhatsApp oficial (Meta) no Empresa: parte 2, telas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (um executor só, em Sonnet, sem segundo revisor). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dona de um salão Empresa conecta o número na Meta, acompanha os avisos aprovados e conversa com a cliente, inclusive depois de 24h, pelas 12 telas da prancha.

**Architecture:** O navegador abre o Embedded Signup da Meta (SDK JS) e entrega `code` + `waba_id` ao servidor, que troca o código por token, grava a conta e cria os modelos. O estado dos modelos e do número vem por webhook, com uma conferência de hora em hora no worker. A tela de Ajustes escolhe entre o cartão atual (Evolution) e o oficial; a conversa recebe do servidor se precisa sair pelo app.

**Tech Stack:** Next.js 16, React, Drizzle + PostgreSQL, pg-boss, Vitest, Testing Library, Playwright, Graph API da Meta por `fetch` injetável, vaul (folhas).

**Spec:** `docs/decisoes/whatsapp-oficial-empresa.md` (a §8 manda onde diverge do resto). **Visual e textos:** `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-whatsapp-oficial.html`, telas 1 a 11 + computador. Copiar os textos de lá.

## Global Constraints

- Branch `feat/whatsapp-meta-telas`, worktree `Projetos\ayumi-whatsapp-meta`. Nada vai para a `main` sem validar local e sem OK do Fernando; migration em produção só com OK.
- `.env.local` aponta para PRODUÇÃO. Teste e migration só em banco `_test` (guard `tests/db-guard.ts`), num Postgres local em Docker (comando em `AGENTS.md`, Git e ambiente).
- Salão na Evolution não muda: `WhatsAppCard`, pareamento e conversa continuam iguais.
- Tudo atrás de `WHATSAPP_META_ENABLED=1`. Variáveis novas, só no servidor: `META_APP_ID`, `META_ES_CONFIG_ID`, `META_ES_SOLUTION_ID` (opcional).
- Token e PIN cifrados com `writeToken`. Nunca logar token, `code`, telefone ou texto de mensagem.
- UI: skills `webcode-design-language`, `webcode-ui-patterns` e `webcode-components` antes de escrever tela; texto de 16px ou mais; ações em folha (celular) ou diálogo (computador), nunca página nova; cores só por token.
- Português do Brasil, voz da prancha. Sem prometer prazo de aprovação da Meta.
- Todo `fetch` para a Meta usa `SEND_TIMEOUT_MS` e tem dublê no teste. A suíte nunca chama a Meta de verdade.
- Antes de começar: ler `AGENTS.md` e as fichas `docs/modulos/whatsapp.md`, `lembretes.md` e `plano-empresa.md`. Regras de UI de lá prevalecem (ícones de `components/ui/Icon.tsx`, erros de `lib/errors.ts`, vaul com `repositionInputs={false}`).
- Verificação: `pnpm vitest run <arquivo>`, `pnpm typecheck`, `pnpm lint`. Um commit por tarefa.

## Review Focus

1. **`waba_id` vem do navegador e pode ser trocado.** Espera-se que só conecte o que o token daquele `code` consegue ler, e que um número de outro salão seja recusado. Teste na Tarefa 4.
2. **Conectou, mas um passo do meio falhou** (criar modelo, sincronizar). Espera-se "Conectado" e nova tentativa pelo worker, nunca a dona refazendo a Meta. Testes nas Tarefas 4 e 5.
3. **Variável com quebra de linha ou espaços seguidos** (nome, serviço, Pix). A Meta recusa; espera-se envio com espaços simples. Teste na Tarefa 2.
4. **A janela fecha com a conversa aberta.** Espera-se que o texto digitado não se perca e apareça no bloco "Abrir no WhatsApp". Teste na Tarefa 7.
5. **Webhook repetido ou fora de ordem.** Espera-se um push só de "avisos aprovados", e desconexão repetida sem erro. Teste na Tarefa 5.

## Mapa de arquivos

| Arquivo | Papel |
|---|---|
| `src/db/migrations/0146_whatsapp_meta_screens.sql` | tabela de modelos e colunas de estado |
| `src/features/messaging/templates.ts` | catálogo puro: texto, categoria, nome na Meta, rótulo |
| `src/features/messaging/meta-graph.ts` | chamada única à Graph API e erro tipado |
| `src/features/messaging/meta-templates.ts` | criar e sincronizar modelos |
| `src/features/messaging/meta-events.ts` | eventos da conta: modelo, número, desconexão |
| `src/features/messaging/meta-sync.ts` | conferência do worker |
| `src/features/whatsapp/official.ts` | quem usa o oficial e o que a tela mostra |
| `src/features/whatsapp/meta-connect.ts` / `meta-actions.ts` | conectar no servidor / server actions |
| `src/features/whatsapp/embedded-signup.ts` | SDK e escuta da janela, no navegador |
| `src/features/whatsapp/OfficialCard.tsx`, `ConnectSheet.tsx`, `NoticesSheet.tsx` | telas 1 a 7 |
| `src/features/messaging/AppHandoff.tsx` | bloco da tela 9 |

---

### Task 1: Migration e tipos

**Files:**
- Create: `src/db/migrations/0146_whatsapp_meta_screens.sql` (próximo número livre na execução: conferir `main` e `origin/claude/empresa`)
- Modify: `src/db/schema.ts`, `src/features/messaging/provider.ts`
- Test: `tests/db/whatsapp-meta-provider.test.ts`

**Interfaces:**
- Produces: tabela `whatsapp_meta_templates` / Drizzle `whatsappMetaTemplates`: `tenant_id` (fk, cascade), `key text`, `status text not null` (valor da Meta, ex. `APPROVED`), `category text`, `rejected_reason text`, `updated_at timestamptz not null default now()`, pk `(tenant_id, key)`. Colunas em `whatsapp_meta_accounts`: `disconnected_at timestamptz`, `disconnect_reason text`, `app_synced_at timestamptz`, `templates_notified_at timestamptz`, `verified_name text`.
- Produces: `WaTenant.meta` ganha `disconnectedAt: Date | null`.

- [ ] **Step 1:** Testes falhando: salão Meta com `disconnected_at` → `messagingForTenant` devolve `null`, `adminForTenant(t).state()` devolve `"close"` **sem** chamar `fetch`, `isWhatsAppConnected` continua `true` (o resumo do admin conta como caído). Outro salão não lê a linha de `whatsapp_meta_templates` (RLS).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Migration só aditiva, com GRANT, RLS `FORCE` e política no padrão da 0131, mais o rollback em comentário. Ajustar `provider.ts`. A tabela nova não entra em `KEEP_TABLES`.
- [ ] **Step 4:** Aplicar no banco `_test`; teste e `pnpm typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(whatsapp): estado dos modelos e da conexão oficial`.

### Task 2: Catálogo de modelos e envio só do que está aprovado

**Files:**
- Create: `src/features/messaging/templates.ts`, `tests/unit/templates.test.ts`
- Modify: `src/features/messaging/notice.ts`, `meta.ts`, `provider.ts`, `send.ts`, `src/lib/errors.ts`, `src/features/services/actions.ts`
- Test: `tests/unit/meta.test.ts`, `tests/unit/notice.test.ts`, `tests/db/reprice.test.ts`

**Interfaces:**
- Produces em `notice.ts`: `TemplateKey` perde `convite_conversa` e ganha `preco_alterado`, com variáveis `["nome","servico","data","hora","valor"]`.
- Produces em `templates.ts`: `TEMPLATES: Record<TemplateKey, { label: string; category: "UTILITY" | "MARKETING"; body: string; example: readonly string[]; buttons?: readonly string[] }>`; `templateName(k): string` (= `bubbly_${k}`); `keyOfTemplate(name: string): TemplateKey | null`; `UTILITY_KEYS: TemplateKey[]` (9); `renderTemplate(k, vars: Record<string, string>): string`; `isSendable(k, row: { status: string; category: string | null } | undefined): boolean`.
- Produces: `metaMessaging` recebe `templateReady: (k: TemplateKey) => Promise<boolean>`. Erros `WINDOW_CLOSED` e `TEMPLATE_NOT_READY`.

Textos (posições na ordem de `TEMPLATE_VARS`; a data já chega como "amanhã", "dia 18/12" ou "quinta-feira, dia 18/12", por isso não há "em" antes dela, diferença de uma palavra para a prancha):

| Chave | Rótulo | Texto |
|---|---|---|
| `lembrete` | Lembrete | `Olá, {{1}}. Lembrete do seu horário: {{2}} às {{3}}, {{4}}, no estabelecimento {{5}}. Você confirma?` |
| `agendamento_confirmado` | Agendamento | `Olá, {{1}}. Seu horário está marcado: {{2}} às {{3}}, {{4}}. Se precisar mudar, responda esta mensagem.` |
| `remarcacao` | Remarcação | `Olá, {{1}}. Seu horário foi remarcado. Novo horário: {{2}} às {{3}}. Se não puder, responda esta mensagem.` |
| `cancelamento` | Cancelamento | `Olá, {{1}}. Este horário foi cancelado: {{2}} às {{3}}. Se tiver dúvida, responda esta mensagem.` |
| `cobranca` | Cobrança | `Olá, {{1}}. O valor pendente do seu horário é {{2}}. Pague por aqui: {{3}} e, se já pagou, desconsidere esta mensagem.` |
| `link_vencido` | Link vencido | `Olá, {{1}}. O link de pagamento deste horário venceu: {{2}} às {{3}}. Responda esta mensagem para receber outro.` |
| `pacote` | Pacote acabando | `Olá, {{1}}. Saldo do seu pacote de {{2}}: {{3}} para usar. Responda esta mensagem para marcar.` |
| `pagamento_recebido` | Pagamento recebido | `Olá, {{1}}. Recebemos seu pagamento de {{2}}. Obrigado!` |
| `preco_alterado` | Aviso de preço novo | `Olá, {{1}}. O valor de {{2}} mudou no seu horário ({{3}} às {{4}}). Novo valor: {{5}}. Se tiver dúvida, responda esta mensagem.` |
| `aniversario` (MARKETING) | Aniversário | `Feliz aniversário, {{1}}! Toda a equipe deseja um dia especial para você.` |

`lembrete` tem os botões `Confirmar`, `Remarcar` e `Cancelar`, que `meta-webhook.ts` já traduz para 1, 2 e 3.

- [ ] **Step 1:** Testes falhando do catálogo, para cada chave: número de `{{n}}` = `TEMPLATE_VARS[k].length` = `example.length`; posições em sequência; o texto não começa nem termina com variável; `keyOfTemplate(templateName(k)) === k`; `keyOfTemplate("lembrete") === null`.
- [ ] **Step 2:** Testes falhando de `isSendable`: `APPROVED` na categoria esperada → `true`; `PENDING`, `PAUSED`, `undefined` ou `lembrete` reclassificado como `MARKETING` → `false`.
- [ ] **Step 3:** Testes falhando do adaptador: modelo sai com `name: "bubbly_lembrete"`; variável `"Corte\n\n e   barba"` sai `"Corte e barba"`; `templateReady` `false` lança `MessagingRejectedError("template_not_ready")` sem chamar `fetch`; janela aberta não consulta `templateReady`; o reenvio do erro 131047 consulta.
- [ ] **Step 4:** Testes falhando de `sendDirect`/`sendNoticeDirect`: `window_closed` e `131047` → `WINDOW_CLOSED`; `template_not_ready` → `TEMPLATE_NOT_READY`; outra recusa continua `WHATSAPP_INVALID_NUMBER`.
- [ ] **Step 5:** Em `tests/db/reprice.test.ts`, trocar o caso "janela fechada: notified 0" por: usa `sendNoticeDirect` com `preco_alterado`, `notified` 1 e mensagem gravada. `pacote` recebe `sessoes` como "1 sessão" ou "3 sessões" (ajustar `wallet/package-nudge.ts` e o teste dele). Rodar tudo → FAIL.
- [ ] **Step 6:** Implementar. `provider.ts` monta `templateReady` lendo `whatsapp_meta_templates`; falha do banco vira `MessagingTransientError("template_lookup")`. Textos: `WINDOW_CLOSED` = "Faz mais de 24h que este cliente não escreve. Envie pelo app do WhatsApp."; `TEMPLATE_NOT_READY` = "A Meta ainda não aprovou este aviso. Ele começa a sair quando for aprovado.".
- [ ] **Step 7:** Rodar os arquivos e a suíte inteira → PASS. Commit `feat(whatsapp): catálogo de modelos e aviso de preço novo`.

### Task 3: Graph API e criação dos modelos

**Files:**
- Create: `src/features/messaging/meta-graph.ts`, `src/features/messaging/meta-templates.ts`
- Test: `tests/unit/meta-templates.test.ts`, `tests/db/meta-templates.test.ts`

**Interfaces:**
- Produces: `graphCall<T>(p: { graphVersion: string; token?: string; method: "GET" | "POST" | "DELETE"; path: string; query?: Record<string,string>; body?: unknown }, fetchImpl?): Promise<T>`; `class MetaGraphError extends Error { status: number; code?: number; subcode?: number }`. A mensagem do erro só tem método, caminho sem query e códigos.
- Produces: `templatePayload(k: TemplateKey)`; `submitTemplates(a: MetaAccount, fetchImpl?): Promise<void>`; `syncTemplates(a: MetaAccount, fetchImpl?): Promise<void>`, com `MetaAccount = { tenantId: string; wabaId: string; phoneNumberId: string; token: string; graphVersion: string }`.

- [ ] **Step 1:** Teste falhando de `templatePayload("lembrete")`: `{ name: "bubbly_lembrete", language: "pt_BR", category: "UTILITY", parameter_format: "POSITIONAL", components: [{ type: "BODY", text, example: { body_text: [[...5 exemplos]] } }, { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Confirmar" }, ...] }] }`. `allow_category_change` não vai.
- [ ] **Step 2:** Testes falhando de banco: `submitTemplates` faz 10 `POST /{waba}/message_templates` e grava status e categoria; erro subcode `2388024` (já existe) não derruba e fica para o `syncTemplates`; erro 500 em um modelo não impede os outros nove; rodar de novo só envia as chaves sem linha.
- [ ] **Step 3:** Testes falhando: `syncTemplates` lê `GET /{waba}/message_templates?fields=name,status,category,rejected_reason,language&limit=100`, segue `paging.next` **só** se o host for `graph.facebook.com`, ignora nome sem prefixo e idioma que não seja `pt_BR`, grava por upsert e atualiza `templates_synced_at`. Erro com query contendo `client_secret` não vaza o segredo na mensagem.
- [ ] **Step 4:** Rodar → FAIL; implementar; rodar → PASS. Commit `feat(whatsapp): cria e acompanha os modelos na Meta`.

### Task 4: Conectar e desconectar no servidor

**Files:**
- Create: `src/features/whatsapp/official.ts`, `meta-connect.ts`, `meta-actions.ts`
- Modify: `.env.example`, `src/lib/errors.ts`
- Test: `tests/db/meta-connect.test.ts`, `tests/db/official-view.test.ts`

**Interfaces:**
- Produces em `official.ts`:
  - `usesOfficialWhatsApp(tenantId: string, env?): Promise<boolean>`: flag ligada **e** (provedor `meta` **ou** assinatura vigente com `getPlan(planId).kind === "empresa"`). "Vigente" usa a mesma escolha de assinatura de `loadPlanView` (`billing/view.ts`); extrair a consulta em vez de copiar. O plano de teste do admin já cria essa assinatura.
  - `type OfficialView = { status: "off" | "connected" | "down"; phone: string | null; name: string | null; approved: number; total: number; pending: boolean; quality: "Boa" | "Atenção" | "Ruim" | null; downReason: "inactive" | "removed" | null; notices: { key: TemplateKey; label: string; state: "ok" | "pending" | "rejected" }[]; signup: { appId: string; configId: string; solutionId: string | null; graphVersion: string } | null }`
  - `loadOfficialView(tenantId: string): Promise<OfficialView>`, só do banco, sem chamar a Meta.
- Produces em `meta-connect.ts`: `connectMeta(tenantId, { code, wabaId, phoneNumberId? }, deps?): Promise<"ok" | "not_finished" | "number_in_use">`.
- Produces em `meta-actions.ts`: `connectOfficial(input): Promise<ActionResult>`, `disconnectOfficial(): Promise<ActionResult>`.

Ordem de `connectMeta`:
1. `GET /oauth/access_token` com `client_id`, `client_secret`, `code` (o `code` vale 5 minutos; sem `redirect_uri`).
2. `GET /{waba}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,is_on_biz_app` com o token novo. Escolhe o `phoneNumberId` informado, se estiver na lista; senão o único com `is_on_biz_app`; senão o único da lista; senão `not_finished`.
3. Número já ligado a outro salão → `number_in_use`.
4. Fora do app (`is_on_biz_app` falso): gera PIN de 6 dígitos com `crypto.randomInt` e chama `POST /{phone}/register`. No app: **pula** o registro.
5. `POST /{waba}/subscribed_apps`.
6. Numa transação: grava a conta (limpando `disconnected_at`, `disconnect_reason`, `app_synced_at` e `templates_notified_at`), põe `whatsapp_provider='meta'` e, se o salão vinha da Evolution, `birthday_auto_send=false` (D3).
7. Sem derrubar a conexão se falhar: `submitTemplates`, `syncTemplates` e, só no app, `POST /{phone}/smb_app_data` com `sync_type` `smb_app_state_sync` e depois `history`; as duas aceitas → `app_synced_at`.

- [ ] **Step 1:** Testes falhando de `connectMeta` com `fetch` falso: caminho no app (sem `/register`, token cifrado no banco, aniversário desligado); fora do app (com `/register`, PIN cifrado); `waba` que o token não lê (erro 100/403) → `not_finished` e nada gravado; número de outro salão → `number_in_use` e o outro intacto; passo 7 falhando → `ok` e `app_synced_at` nulo; reconectar mantém `birthday_auto_send` ligado.
- [ ] **Step 2:** Testes falhando de `usesOfficialWhatsApp`: flag desligada → `false` mesmo com plano Empresa; Empresa ativo → `true`; Individual → `false`; provedor `meta` sem assinatura → `true`.
- [ ] **Step 3:** Testes falhando de `loadOfficialView`: 6 `APPROVED` + 3 `PENDING` → `approved 6, total 9, pending true`; aniversário só entra em `notices` com `birthday_auto_send` ligado e nunca em `total`; `GREEN/YELLOW/RED` → Boa/Atenção/Ruim, qualquer outro valor → `null`; `lembrete` reclassificado → `rejected`; `PRIMARY_INACTIVITY` → `inactive`, outro motivo → `removed`.
- [ ] **Step 4:** Rodar → FAIL; implementar. As actions usam `writableOrReadOnly`, validam com zod (`code` até 2.000 caracteres, ids `^\d{5,30}$`) e recusam com `NOT_ALLOWED` quem não passa em `usesOfficialWhatsApp`. `disconnectOfficial` usa `adminForTenant(t).disconnect()`. Erros novos: `WHATSAPP_NOT_FINISHED` = "A conexão não terminou. Nada mudou no seu WhatsApp."; `WHATSAPP_NUMBER_IN_USE` = "Este número já está conectado a outro estabelecimento no Bubbly.".
- [ ] **Step 5:** Rodar → PASS. Commit `feat(whatsapp): conecta o número oficial no servidor`.

### Task 5: Eventos da Meta e conferência no worker

**Files:**
- Create: `src/features/messaging/meta-events.ts`, `src/features/messaging/meta-sync.ts`
- Modify: `src/features/messaging/meta-webhook.ts`, `src/app/api/whatsapp/meta/webhook/route.ts`, `src/worker/index.ts`, `src/features/admin/alerts-text.ts`
- Test: `tests/unit/meta-webhook.test.ts`, `tests/unit/meta-webhook-route.test.ts`, `tests/db/meta-events.test.ts`

**Interfaces:**
- `parseMetaWebhook` continua com a mesma assinatura e passa a ler também `field: "smb_message_echoes"`: `value.message_echoes[]` vira `InboundText` com `fromMe: true` e `phoneDigits` = dígitos de `to`.
- Produces: `parseMetaEvents(body: unknown): MetaEvent[]`, com `MetaEvent = { wabaId: string } & ({ type: "template"; name: string; status: string; category: string | null; reason: string | null } | { type: "category"; name: string; category: string } | { type: "removed"; reason: string | null } | { type: "reconnected" })`. Origem: `message_template_status_update`, `template_category_update` (só quando há `previous_category`), `account_update` (`PARTNER_REMOVED` e `ACCOUNT_OFFBOARDED` → `removed`; `ACCOUNT_RECONNECTED` → `reconnected`). **Em `PARTNER_REMOVED` o `entry.id` não é a WABA: usar `value.waba_info.waba_id`.** Nos outros, `entry.id`.
- Produces: `applyMetaEvents(events: MetaEvent[], push: PushPort | null): Promise<void>`; `notifyTemplatesDone(tenantId: string, push: PushPort | null): Promise<void>`; `runMetaSync(push: PushPort | null, now: Date, fetchImpl?): Promise<{ checked: number; failed: number }>`.

- [ ] **Step 1:** Testes falhando do eco: texto digitado no app é gravado com `kind: "phone"` na conversa certa; não muda `lastInboundAt`; eco repetido não duplica; número que não é cliente não é guardado.
- [ ] **Step 2:** Testes falhando dos eventos: `APPROVED` atualiza a linha; modelo sem prefixo `bubbly_` é ignorado; WABA desconhecida é ignorada; `PARTNER_REMOVED` grava `disconnected_at` e o motivo e manda um push ao salão ("O WhatsApp parou de enviar avisos"); repetido não manda de novo; `reconnected` limpa os dois campos.
- [ ] **Step 3:** Testes falhando do fim da análise: com os 9 de utilidade decididos, sai **um** push ("A Meta terminou de analisar seus avisos", `/ajustes/whatsapp`), protegido por `update ... set templates_notified_at = now() where templates_notified_at is null returning`. Recusa, pausa ou reclassificação manda push ao admin (`notifyAdmins`) com o nome do modelo e **sem** nome de salão.
- [ ] **Step 4:** Testes falhando de `runMetaSync`: pula contas com `disconnected_at`; atualiza `quality`; reenvia modelos sem linha; refaz `smb_app_data` só se `app_synced_at` é nulo e `connected_at` tem menos de 24h; erro em um salão não para o próximo; token recusado (190/401) grava `disconnected_at`.
- [ ] **Step 5:** Rodar → FAIL; implementar. Rota: `applyMetaEvents` antes do laço de mensagens. Worker: fila `whatsapp-meta-sync`, `30 * * * *`, só com a flag ligada. No mesmo arquivo, o `collectDigest` hoje só recebe `adminForTenant` se a Evolution existir: usar `whatsappConfigured()` para o salão Meta caído entrar no resumo.
- [ ] **Step 6:** Rodar → PASS. Commit `feat(whatsapp): acompanha modelos, quedas e mensagens do celular`.

### Task 6: Telas de conexão (1 a 7)

**Files:**
- Create: `src/features/whatsapp/embedded-signup.ts`, `OfficialCard.tsx`, `ConnectSheet.tsx`, `NoticesSheet.tsx`
- Modify: `src/features/settings/connection-bodies.tsx`, `src/app/(app)/ajustes/whatsapp/page.tsx`, `next.config.ts`
- Test: `tests/unit/embedded-signup.test.ts`, `tests/unit/official-card.test.tsx`

**Interfaces:**
- Consumes: `OfficialView`, `connectOfficial`, `disconnectOfficial`.
- Produces: `openEmbeddedSignup(cfg: NonNullable<OfficialView["signup"]>): Promise<{ code: string; wabaId: string; phoneNumberId?: string } | null>` (`null` = não terminou); `loadMetaSdk(cfg): Promise<void>`; `<OfficialCard view={OfficialView} autoOpen={boolean} />`.

Decisões:
- **CSP:** a política vale por documento carregado, então liberar a Meta só em `/ajustes/whatsapp` (regra própria em `next.config.ts`, como `/p/:token`). "Conectar WhatsApp" e "Conectar de novo" fazem navegação completa (`<a href="/ajustes/whatsapp?conectar=1">`, não `Link`), e a página abre a folha da tela 2 sozinha. O SDK carrega enquanto a dona lê. Liberar: `script-src` e `connect-src` com `https://connect.facebook.net https://*.facebook.com`; `frame-src https://*.facebook.com`. Conferir o endereço do SDK na página `embedded-signup/implementation` da Meta antes de fixar.
- **SDK:** `FB.login(cb, { config_id, response_type: "code", override_default_response_type: true, extras: { setup: solutionId ? { solutionID: solutionId } : {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" } })`, chamado direto no clique, sem `await` antes, para o navegador não bloquear a janela.
- **Escuta:** aceitar só origem `https:` com host `facebook.com` ou terminado em `.facebook.com` (a checagem `endsWith('facebook.com')` da documentação aceitaria `evilfacebook.com`). Sucesso = `FINISH` ou `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`. O `code` e o evento podem chegar em qualquer ordem: depois do primeiro, esperar o outro por 5 segundos. Retirar a escuta ao terminar.
- **App da loja** (`isNativeShell`): a janela da Meta não abre dentro da casca. No lugar do botão: "Para conectar, abra o Bubbly no navegador do celular ou no computador." Não está na prancha; mostrar ao Fernando na validação.

- [ ] **Step 1:** Testes falhando de `embedded-signup`: `code` antes do evento e evento antes do `code` → mesmo resultado; `CANCEL`, `ERROR`, callback sem `code` e 5 segundos sem o par → `null`; origens `https://evilfacebook.com` e `http://www.facebook.com` ignoradas; JSON inválido não lança.
- [ ] **Step 2:** Testes falhando do cartão, um por tela: 1 (o que ter em mãos e "Conectar WhatsApp"); 2 (quatro avisos, "Continuar na Meta", "Revisar mensagens" → `/ajustes/mensagens`); 4 ("6 de 9 aprovados"); 5 ("9 de 9", saúde "Boa"; sem a linha de saúde quando `quality` é `null`); 6 ("Parado" com o texto de muitos dias sem uso só em `inactive`; em `removed`: "O número foi desconectado da Meta."); conexão não terminada com "Tentar de novo", nunca junto de "Parado"; 7 (recusado mostra "O Bubbly já foi avisado e vai corrigir o texto. Você não precisa fazer nada."). Desconectar pede confirmação.
- [ ] **Step 3:** Teste falhando: `WhatsAppBody` mostra o cartão atual quando `usesOfficialWhatsApp` é `false`.
- [ ] **Step 4:** Rodar → FAIL; carregar as skills `webcode-*`; implementar. Folha no celular e diálogo no computador no padrão de `WhatsAppWarning.tsx`. Durante `connectOfficial`, botão ocupado com "Conectando…"; no sucesso, `router.refresh()` e tirar `?conectar=1` do endereço.
- [ ] **Step 5:** Rodar → PASS. Com `next dev` em banco `_test`, tirar prints em 375, 768 e 1280px, comparar com a prancha e conferir console sem violação de CSP. Commit `feat(whatsapp): telas de conexão do WhatsApp oficial`.

### Task 7: Conversa com mais de 24h (8, 9 e computador)

**Files:**
- Create: `src/features/messaging/AppHandoff.tsx`
- Modify: `src/features/messaging/actions.ts`, `window.ts`, `ChatSheet.tsx`, `meta.ts`
- Test: `tests/unit/app-handoff.test.tsx`, `tests/unit/meta.test.ts`, `tests/db/whatsapp-window.test.ts`

**Interfaces:**
- `loadConversation(clientId): Promise<ActionResult<{ messages: ConversationMessage[]; handoff: Handoff | null }>>`, com `Handoff = { phoneDigits: string; everWrote: boolean }`. Só não é nulo em salão `meta`, cliente com telefone e janela fechada. Único consumidor: `ChatSheet`.
- `handoffUrl(phoneDigits: string, text: string, desktop: boolean): string`: celular `https://wa.me/<dígitos>?text=`, computador `https://web.whatsapp.com/send?phone=<dígitos>&text=`, texto com `encodeURIComponent`.
- `<AppHandoff firstName text onText handoff />`.
- `metaMessaging` ganha `sendImage` (a tela 8 é "igual a hoje"): `POST /{phone}/media` em multipart (`messaging_product`, `type=image/jpeg`, `file`), depois `type: "image"` com `id` e `caption`. Mesma regra de janela do `sendText`.

- [ ] **Step 1:** Testes falhando de servidor: Evolution → `handoff` nulo; Meta com mensagem há 23h59 → nulo; há 24h → preenchido, `everWrote: true`; nunca escreveu → `everWrote: false`; cliente sem telefone → nulo.
- [ ] **Step 2:** Testes falhando de tela: texto "Faz mais de 24h que Marina não escreve, e a Meta só deixa continuar por lá."; sem histórico, "Marina ainda não escreveu para o estabelecimento, e a Meta só deixa começar pelo app."; botão "Abrir no WhatsApp" (celular) e "Abrir no WhatsApp Web" (computador); sem texto, abre a conversa sem `text`; `&`, `#` e quebra de linha chegam intactos na URL; emoji e foto não aparecem neste modo.
- [ ] **Step 3:** Testes falhando da virada: com texto digitado, quando a consulta de 4 segundos traz `handoff`, o texto continua no bloco; quando o envio devolve `WINDOW_CLOSED`, a mensagem sai da lista de falhas, o texto volta para o campo e a conversa recarrega; `handoff` volta a nulo → campo normal com o texto.
- [ ] **Step 4:** Testes falhando de `sendImage`: janela fechada não sobe a mídia; erro no upload usa a mesma tradução de erros.
- [ ] **Step 5:** Rodar → FAIL; implementar. O link é `<a target="_blank" rel="noopener noreferrer">`. O Bubbly **não** grava a mensagem ao abrir o app (a dona pode desistir): ela aparece quando o eco chega. O rascunho fica até a dona fechar a folha.
- [ ] **Step 6:** Rodar → PASS, mais `tests/unit` inteiro. Prints em 375 e 1280px. Commit `feat(mensagens): continua a conversa no app depois de 24h`.

### Task 8: Mensagens, aniversário e consentimento (10 e 11)

**Files:**
- Create: `src/features/messaging/costs.ts`
- Modify: `src/app/(app)/ajustes/mensagens/page.tsx`, `src/features/reminders/MessagesCenter.tsx`, `src/features/messaging/templates.ts`, `src/features/clients/BirthdayOfferCard.tsx`, `src/features/clients/birthday-data.ts`, `src/features/public-booking/book.ts`, `src/app/s/[slug]/BookingFlow.tsx`
- Test: `tests/unit/messages-official.test.tsx`, `tests/db/client-birthday.test.ts`, teste de banco existente do agendamento online

**Interfaces:**
- Produces: `MARKETING_MESSAGE_CENTS = 32` em `costs.ts`, com a origem no comentário (tabela interna, a confirmar no cartão de preços em BRL da Meta).
- Produces: `TEMPLATE_OF_MESSAGE: Partial<Record<MessageKey, TemplateKey>>` em `templates.ts`: `booking→agendamento_confirmado`, `first` e `second→lembrete`, `deposit→cobranca`, `reschedule→remarcacao`, `cancel→cancelamento`. `replies` fica fora: resposta sempre sai com a janela aberta.
- Produces: `countBirthdaysInMonth(tx: Tx, month: number): Promise<number>`: com telefone, sem SAIR e sem anonimizadas, igual a `runBirthdays`.
- `MessagesCenter` ganha `official?: boolean`; `BirthdayOfferCard` ganha `cost?: { monthLabel: string; count: number } | null` (nulo = Evolution, liga direto como hoje).

- [ ] **Step 1:** Testes falhando: com `official`, o editor de `first` mostra "Seu texto" e "Texto padrão" com as frases da prancha e o modelo preenchido por `renderTemplate`; `replies` não mostra o segundo cartão; sem `official`, nada muda.
- [ ] **Step 2:** Testes falhando do aniversário: ligar abre a folha com "cerca de R$ 0,32 por cliente" e "Você tem 12 aniversariantes em janeiro, cerca de R$ 3,84."; zero aniversariantes esconde essa linha; "Deixar desligado" não chama a action; "Ligar aniversário" chama uma vez; desligar não pergunta. O mês é o próximo do calendário de Brasília (dezembro → janeiro).
- [ ] **Step 3:** Testes falhando do consentimento: agendar pelo link grava `wa_optin_at` na cliente nova e na antiga que estava nula, sem mudar data já gravada. Acima do botão final: "Ao agendar, você aceita receber avisos deste horário pelo WhatsApp."
- [ ] **Step 4:** Rodar → FAIL; implementar → PASS. Prints das telas 10 e 11. Commit `feat(mensagens): texto padrão, custo do aniversário e consentimento`.

### Task 9: Verificação final

**Files:**
- Create: `tests/e2e/whatsapp-oficial.spec.ts`
- Modify: `docs/modulos/whatsapp.md`, `lembretes.md`, `agendamento-online.md`, `CONFIGURACAO.md`

- [ ] **Step 1:** E2E com salão Meta semeado no banco `_test` e nenhuma chamada à Meta: cartão conectado, "Ver avisos", conversa fechada com o link certo, conversa aberta com o campo normal e a folha do aniversário. Conferir também que um salão Individual vê o cartão antigo.
- [ ] **Step 2:** Atualizar as fichas dos módulos e, em `CONFIGURACAO.md`, o guia da Meta: variáveis; campos a assinar no webhook (`messages`, `message_template_status_update`, `template_category_update`, `account_update`, `smb_message_echoes`); **não** assinar `history` nem `smb_app_state_sync`, para não receber conversas antigas e contatos que o Bubbly não usa; como corrigir um modelo recusado (editar com `POST /{template_id}`). Rodar `graphify update .`.
- [ ] **Step 3:** `pnpm typecheck`, `pnpm lint`, `pnpm test` e `pnpm test:e2e tests/e2e/whatsapp-oficial.spec.ts tests/e2e/mensagem.spec.ts tests/e2e/largura.spec.ts --trace off` → tudo verde; guardar a saída.
- [ ] **Step 4:** Validação local com o Fernando, comparando com a prancha. Com app da Meta em modo desenvolvimento, conta e número de teste: enviar um lembrete, responder pelo botão e receber o eco. Sem essas contas, registrar o passo como **não testado**; não dar a entrega como pronta para venda.
- [ ] **Step 5:** PR em rascunho com os prints. Merge e migration em produção só com OK.

## Fora deste plano

- Contrato com a Gupshup, aprovação como Tech Provider e linha de crédito: sem eles, a Bubbly não consegue pagar os modelos de um salão real.
- Consentimento quando é a dona que cadastra a cliente: a spec pede o registro, mas a prancha não tem essa tela. Decidir antes de vender o Empresa.
- Mostrar ou bloquear pela franquia de mensagens e importar conversas antigas do celular.
