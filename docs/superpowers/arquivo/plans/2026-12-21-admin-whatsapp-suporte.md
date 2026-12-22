# WhatsApp do suporte no admin — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Em Admin › Suporte, conectar o número de suporte da Bolha na Evolution (código + QR, situação, desconectar) e ligar/desligar a IA de suporte pela chave `platform_support_contact.agent_enabled`.

**Architecture:** A lógica de pareamento dos salões (`renewPairing`) passa a aceitar qualquer instância (`pairInstance`); o suporte usa a instância `BOLHA_INSTANCE` com webhook em `/api/whatsapp/bolha`. Um módulo puro (`connection.ts`) decide o que fazer com a Evolution injetada; ações de servidor só para admin chamam esse módulo; um cartão cliente mostra o estado.

**Tech Stack:** Next.js server actions, Evolution (`evolutionAdmin`/`adminFromEnv`), Drizzle `sql`, Vitest, componentes do app (`QrImage`, `Switch`, `notify`).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-21-admin-whatsapp-suporte-design.md`

## Global Constraints

- Toda ação: `requireAdmin()` + `logAdminAccess` (ações `support_wa_pair`, `support_wa_disconnect`, `support_agent_on`, `support_agent_off`). Telefone nunca em log.
- Instância = `process.env.BOLHA_INSTANCE`; nunca vem do cliente. Sem `BOLHA_INSTANCE` ou sem Evolution (`adminFromEnv()` nulo) → `fail("WHATSAPP_UNAVAILABLE")` e o cartão mostra o que falta, sem botões.
- Número pareado = o salvo em "número do suporte" (`getSupportPhone()`); o cliente não manda telefone.
- Chave da IA só liga com estado `open`; desligar sempre pode.
- Textos em pt-BR, sem citar o Fernando; visual segue `webcode-*` e o admin atual (`rounded-2xl bg-surface p-4`).
- Refatoração (`pairInstance`) em commit separado do comportamento novo.

## Review Focus

1. `BOLHA_INSTANCE` ausente → cartão explica e não oferece botão (teste na Task 3, ação `supportWhatsappStatus`).
2. Pedir código com o número já conectado → não derruba a conexão, devolve `connected: true` (teste na Task 2).
3. Ligar a IA com o número desconectado → recusado com `fail("VALIDATION", "state")` e a chave continua desligada (teste na Task 2).
4. Webhook do suporte apontando para `/api/whatsapp/webhook` dos salões → mensagens nunca chegariam na Bolha (teste na Task 2: URL termina em `/api/whatsapp/bolha?token=`).
5. Dois cliques em "Gerar código" → uma renovação só (`renewOnce` com a chave `"bolha"`, teste na Task 2).

---

### Task 1: `pairInstance` (refatoração sem mudança de comportamento)

**Files:** Modify `src/features/whatsapp/core.ts`; Test `tests/unit/whatsapp-renew.test.ts`

**Interfaces:**
- Produces: `pairInstance(admin: WhatsAppAdmin, instance: string, phoneRaw: string, opts?: RenewOptions): Promise<PairResult>`; `renewPairing(admin, tenantId, phoneRaw, opts)` vira `pairInstance(admin, instanceName(tenantId), phoneRaw, opts)`.

- [ ] **Step 1:** Teste novo: `pairInstance(evo.admin, "bolha-suporte", "(11) 98765-4321", { sleep: noSleep })` com a instância inexistente na Evolution falsa devolve `{ ok: true, instance: "bolha-suporte", pairingCode: expect.any(String) }`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/whatsapp-renew.test.ts tests/unit/evolution.test.ts` → FAIL (função não existe).
- [ ] **Step 3:** Mover o corpo de `renewPairing` para `pairInstance` trocando `instanceName(tenantId)` pelo parâmetro.
- [ ] **Step 4:** Rodar de novo → PASS (testes antigos intactos).
- [ ] **Step 5:** Commit `refactor(whatsapp): pareamento aceita qualquer instância`.

### Task 2: Conexão do suporte e chave da IA (núcleo + ações)

**Files:** Create `src/features/suporte-ia/connection.ts`, `src/features/suporte-ia/admin-actions.ts`; Modify `src/features/messaging/webhook-url.ts`; Test `tests/unit/suporte-ia-connection.test.ts`

**Interfaces:**
- Consumes: `pairInstance`, `renewOnce`, `currentState` (Task 1 / core), `getSupportPhone`, `getSupportAgentEnabled`, `setSupportAgentEnabled` (`src/features/support/contact.ts`).
- Produces:
  - `bolhaWebhookUrl(instance: string, env?): string | null` em `webhook-url.ts` → `${BETTER_AUTH_URL}/api/whatsapp/bolha?token=${token(instance)}` (mesmo token que `isValidWebhookToken` confere).
  - Em `connection.ts`: `type SupportWa = { state: WaState; agentEnabled: boolean; phone: string }`; `pairSupport(admin, instance, phone, previous: string | null, deps?: { webhook(url): string | null; sleep? }): Promise<{ pairingCode: string; qr: string | null } | { connected: true } | { error: "phone" }>` (usa `renewOnce("bolha", …)`, depois `admin.setWebhook(instance, bolhaWebhookUrl(instance))` quando houver URL); `canEnableAgent(state: WaState): boolean` (`state === "open"`).
  - Em `admin-actions.ts` (`"use server"`): `supportWhatsappStatus(): Promise<ActionResult<SupportWa | { missing: "instance" | "evolution" }>>` (com `open`, garante o webhook do suporte); `pairSupportWhatsapp(previous?: string | null): Promise<ActionResult<{ pairingCode: string; qr: string | null; connected?: boolean }>>`; `disconnectSupportWhatsapp(): Promise<ActionResult>`; `setSupportAgent(on: boolean): Promise<ActionResult>`.

- [ ] **Step 1:** Testes (`connection.ts` com Evolution falsa de `whatsapp-renew.test.ts`, extraída para `tests/fake-evolution.ts` se precisar reaproveitar): `pairSupport` em instância nova → código + `setWebhook` chamado com URL terminando em `/api/whatsapp/bolha?token=` (Review 4); instância `open` → `{ connected: true }` e nenhum `logout` (Review 2); telefone inválido → `{ error: "phone" }`; duas chamadas simultâneas → um `create` só (Review 5); `canEnableAgent("open") === true` e `"close"`, `"connecting"`, `"none"` → false (Review 3); `bolhaWebhookUrl` sem `BETTER_AUTH_URL` → null.
- [ ] **Step 2:** `pnpm vitest run tests/unit/suporte-ia-connection.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `connection.ts` e `bolhaWebhookUrl`. Em `admin-actions.ts`: `setSupportAgent(true)` lê o estado e recusa com `fail("VALIDATION", "state")` se `!canEnableAgent`; registra `logAdminAccess`; `revalidatePath("/admin/suporte")`.
- [ ] **Step 4:** Rodar → PASS; `pnpm typecheck`.
- [ ] **Step 5:** Commit `feat(suporte-ia): conexão do WhatsApp do suporte e chave da IA pelo admin`.

### Task 3: Cartão "WhatsApp do suporte" em Admin › Suporte

**Files:** Create `src/features/suporte-ia/ui/SupportWhatsAppCard.tsx`; Modify `src/app/admin/suporte/page.tsx`; Test `tests/unit/suporte-ia-connection.test.ts` (texto de estado)

**Interfaces:**
- Consumes: ações da Task 2, `QrImage` (`src/features/whatsapp/QrImage`), `Switch`, `notify`.
- Produces: `supportWaLabel(state: WaState | "missing"): { text: string; tone: "ok" | "wait" | "off" }` em `connection.ts` (puro, testável): `open` → "Conectado", `connecting` → "Aguardando o código", `close`/`none` → "Desconectado", `missing` → "Falta configurar a Evolution no servidor".

- [ ] **Step 1:** Teste de `supportWaLabel` com os 5 estados acima.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar `supportWaLabel` e o cartão: título "WhatsApp do suporte", número salvo, situação com o rótulo, botão "Conectar"/"Gerar novo código" (mostra código em letras grandes + `QrImage`), consulta a situação a cada 5 s enquanto o código está na tela (para ao conectar), botão "Desconectar" com confirmação, `Switch` "IA de suporte" desabilitado fora de `open` com a frase "Conecte o número para ligar". Na página, o cartão entra na mesma `section` do número, acima do `SupportPhoneForm`, com estado inicial lido no servidor (`supportWhatsappStatus`).
- [ ] **Step 4:** Rodar testes → PASS; `pnpm typecheck`; eslint nos arquivos tocados; abrir `/admin/suporte` local (banco `bubbly-local-db`, `DATABASE_URL` por env) e conferir que o cartão renderiza sem Evolution (mensagem "Falta configurar…") — print para o Fernando.
- [ ] **Step 5:** Atualizar `docs/modulos/suporte.md` e `docs/modulos/bolha.md` (cartão, chave no banco, fim de `SUPPORT_AGENT_ENABLED`), `graphify update .`. Commit `feat(suporte-ia): cartão WhatsApp do suporte em Admin › Suporte`.
