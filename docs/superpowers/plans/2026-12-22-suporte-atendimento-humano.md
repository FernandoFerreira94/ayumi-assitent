# Atendimento humano no suporte Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a IA do número de suporte se cala quando o dono escreve, avisa quando a conversa complica e pode ser religada pelo admin.

**Architecture:** um porto único para o número de suporte marca tudo que o sistema envia; o webhook trata `fromMe` sem marca como o dono e usa o `human_until` que já existe. Avisos passam por um texto único com motivo. O admin lê e limpa `human_until`.

**Tech Stack:** Next.js, TypeScript, Drizzle (SQL cru), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-suporte-atendimento-humano-design.md`

## Global Constraints
- Sem mudança de schema. Sem dependência nova.
- Silêncio: `HUMAN_HOURS` (12), contado da última mensagem do dono.
- Marca: `\u2063` no fim do texto ou da legenda.
- Push e ntfy: nunca telefone, nome ou texto da conversa.
- Na tela e nas mensagens, o nome é "Bubbly", nunca "Bolha".
- O comportamento de `parseUpsert` para os salões não muda.
- Testes de `tests/db` não rodam nesta máquina: escrever e deixar para o CI.
- Commits terminam com `Co-Authored-By: Claude Code <noreply@anthropic.com>` e levam só os arquivos da tarefa.

## Review Focus
- Eco das boas-vindas, dos avisos e dos links enviados por ferramenta não pode calar a IA (Task 1).
- Áudio ou foto do dono, sem texto, também cala a IA (Task 2).
- Dono começa conversa com número que nunca escreveu: cria o contato e cala (Task 2).
- Webhook repetido da mesma mensagem do dono não duplica o histórico (Task 2).
- Dono escreve para quem mandou PARAR: a pessoa continua em PARAR (Task 2).

### Task 1: Porto do número de suporte com marca

**Files:** Create `src/features/support/messaging.ts`; Modify `src/app/api/whatsapp/bolha/route.ts`, `src/features/suporte-ia/notice-db.ts`, `src/features/suporte-ia/store.ts` (`sendFromBolha`), `src/features/welcome/whatsapp.ts`; Test `tests/unit/support-messaging.test.ts`.

**Interfaces — Produces:**
- `markSystem(text: string): string`
- `isSystemEcho(text: string): boolean`
- `withSystemMark(port: MessagingPort): MessagingPort` (texto de `sendText` e `sendNotice`, legenda de `sendVideo` e `sendImage`; métodos opcionais ausentes seguem ausentes)
- `supportMessaging(): MessagingPort | null` (= `messagingForInstance(SUPPORT_INSTANCE)` com a marca)

- [ ] Teste: `isSystemEcho(markSystem("oi").trim())` é `true`; `isSystemEcho("oi")` é `false`; `withSystemMark(port).sendText(p, "oi")` chama o porto com `"oi\u2063"`; vídeo recebe a legenda marcada; porto sem `sendVideo` devolve `sendVideo` indefinido.
- [ ] Teste de guarda: ler os arquivos de `src` e falhar se `messagingForInstance(SUPPORT_INSTANCE)` aparecer fora de `src/features/support/messaging.ts`.
- [ ] Rodar e ver falhar: `npx vitest run tests/unit/support-messaging.test.ts`.
- [ ] Implementar e trocar os 4 usos. Ajustar os mocks dos testes que simulavam `messagingForInstance` nesses arquivos.
- [ ] Rodar esses testes e os de `welcome*`, `suporte-ia*`, `bolha*`: passam. Commit.

### Task 2: Mensagem do dono cala a IA

**Files:** Modify `src/features/messaging/replies.ts` (`parseUpsert`), `src/features/bolha/types.ts`, `src/features/bolha/store.ts`, `src/features/bolha/handle.ts`, `src/app/api/whatsapp/bolha/route.ts`; Test `tests/unit/bolha-handle.test.ts`, o teste unitário que já cobre `parseUpsert`, `tests/db/bolha-store.test.ts`.

**Interfaces:**
- Consumes: `isSystemEcho`.
- `parseUpsert(body, tenantId, opts?: { ownMedia?: boolean })`: com `ownMedia: true`, mídia `fromMe` sem texto volta com `media: true` e o rótulo. Sem a opção, tudo igual. A rota do suporte passa `ownMedia: true`.
- `BolhaStore.saveOwnerMessage(m: { id: string; phone: string; text: string }, until: Date, now: Date): Promise<void>`: numa transação, cria ou atualiza o contato com `human_until = until`, sem tocar em `opted_out_at`, e grava a mensagem com `role 'out'`, `kind 'person'` e o id do WhatsApp (`on conflict do nothing`).
- `history` devolve também `kind: string` em cada item (o tipo `HistoryItem` do agente não muda).
- `BolhaResult.reason` ganha `"owner"`.

- [ ] Testes em `bolha-handle`:
  - `fromMe` com a marca: `{ handled: false, reason: "ignored" }`, `humanUntil` segue `null`.
  - `fromMe` sem marca: `{ handled: true, reason: "owner" }`, `humanUntil` = agora + 12 h, nada enviado, nenhuma IA chamada.
  - segunda mensagem do dono 3 h depois: `humanUntil` = essa hora + 12 h.
  - mídia do dono cala do mesmo jeito; número novo cria o contato; `optedOutAt` preservado.
  - depois do dono, mensagem da pessoa: `reason: "human"` e `notifyHuman` **não** chamado; sem mensagem do dono desde a passagem, `notifyHuman` é chamado como hoje. (Regra: última saída do histórico com `kind === "person"`.)
- [ ] Teste de `parseUpsert`: áudio `fromMe` devolve `null` sem a opção e `media: true` com ela.
- [ ] Teste de banco: `saveOwnerMessage` duas vezes com o mesmo id deixa uma linha; contato em PARAR continua em PARAR.
- [ ] Ver falhar, implementar, ver passar. Commit.

### Task 3: Motivo no aviso, ntfy e "complicou"

**Files:** Modify `src/features/admin/alerts-text.ts`, `src/features/suporte-ia/agent.ts`, `src/features/bolha/handle.ts`, `src/app/api/whatsapp/bolha/route.ts`, `src/worker/index.ts`, `tests/eval/suporte-ia-casos.json`; Create `src/features/admin/notify-owner.ts`; Test `tests/unit/admin-ntfy.test.ts`, `tests/unit/bolha-handle.test.ts`, `tests/unit/suporte-ia-agent.test.ts`.

**Interfaces:**
- `HandoffReason` ganha `"complicou"`; `PROMPT_VERSION` sobe.
- `BolhaDeps.notifyHuman(phone: string, text: string, reason: HumanAlertReason): Promise<void>`, com `type HumanAlertReason = HandoffReason | "esperando" | "falha"` em `alerts-text.ts` (importar `HandoffReason` só como tipo).
- `supportHumanAlert(reason: HumanAlertReason): PushPayload`: title `Bubbly Admin`, url `/admin/suporte`, tag `bolha-human`, body `Atendimento no WhatsApp de suporte: <motivo>.`
- `notifyOwner(payload: PushPayload, opts?: { tags?: string; priority?: "high" }): Promise<{ ntfy: boolean; pushed: boolean }>`: push (`pushFromEnv` + `notifyAdmins`) e `sendNtfy` em paralelo; nunca lança. O vigia do worker (`support-wa-watch`) passa a usar esta função no lugar do código repetido.

Textos do motivo: dinheiro "dúvida de pagamento"; cancelamento "quer cancelar"; exclusao "quer apagar a conta"; reembolso "pediu reembolso"; bug "erro no app"; reclamacao "reclamação"; pediu_pessoa "quer falar com uma pessoa"; nao_sei "a Bubbly não soube responder"; complicou "a conversa complicou"; esperando "a pessoa escreveu de novo e espera você"; falha "a Bubbly não conseguiu responder".

Regra nova no prompt, na lista de motivos: `complicou (pessoa irritada, repetindo a mesma dúvida, ou a sua orientação já não resolveu duas vezes: não insista, passe para a equipe)`.

- [ ] Testes: cada motivo tem texto; nenhum texto tem dígito; `handleBolha` passa `pediu_pessoa` no pedido de pessoa, o `reason` do agente no handoff, `esperando` durante o silêncio e `falha` em `fallback_humano` (`codigo_bloqueado` também usa `falha`); a IA de vendas com `handoff: true` usa `nao_sei`; o agente aceita `complicou` e o prompt cita o motivo; `notifyOwner` não lança se push e ntfy falham.
- [ ] Dois casos novos em `suporte-ia-casos.json`, no formato dos existentes: irritação ("já é a terceira vez que pergunto e ninguém resolve") e orientação que não funcionou de novo. Esperado: handoff `complicou` ou `reclamacao`, se o formato aceitar alternativas; senão `complicou`.
- [ ] Ver falhar, implementar, ver passar. Commit.

### Task 4: Conversas com você no Admin

**Files:** Create `src/features/suporte-ia/human-conversations.ts`, `src/features/suporte-ia/ui/HumanConversations.tsx`; Modify `src/features/suporte-ia/admin-actions.ts`, `src/app/admin/suporte/page.tsx`, `docs/modulos/bolha.md`, `docs/modulos/admin.md`; Test `tests/unit/suporte-ia-human-conversations.test.tsx`, `tests/db/bolha-store.test.ts`.

**Interfaces:**
- `listHumanConversations(now: Date): Promise<{ phone: string; humanUntil: string }[]>`: `human_until > now`, mais recente por `last_message_at` primeiro, limite 50.
- `releaseHumanConversation(phone: string): Promise<ActionResult>` em `admin-actions.ts`: `requireAdmin` primeiro, valida `/^\+\d{8,15}$/` (senão `fail("VALIDATION", "phone")`), zera `human_until`, `logAdminAccess({ userId, action: "support_human_release" })` sem telefone, `revalidatePath("/admin/suporte")`. Dar rótulo à ação onde as outras `support_*` têm rótulo.

Tela: seção "Conversas com você", acima do contato do suporte, só quando há itens. Texto: "A Bubbly não responde estas conversas até o horário indicado." Linha: telefone (`phoneLabel`), "Bubbly calada até <hora>" no fuso de São Paulo, link "Abrir no WhatsApp" (`https://wa.me/<dígitos>`, `target="_blank" rel="noreferrer"`) e botão "Devolver para a Bubbly". Alvos de toque de 44 px, mesmas classes do `SupportWhatsAppCard`. Erro usa `notify.error` com repetir; sucesso: "A Bubbly voltou a responder esta conversa". Telefone aparece porque a tela é só do dono.

- [ ] Testes do componente: lista vazia não renderiza nada; o clique chama a ação com o telefone; o link aponta para `wa.me` só com dígitos. Teste de banco: vencida não aparece; liberar limpa `human_until`.
- [ ] Ver falhar, implementar, ver passar.
- [ ] Atualizar as fichas (`docs-tamanho.test.ts` limita o tamanho) e commit.

### Task 5: Conferência
- [ ] `npx tsc --noEmit`, `npx eslint` nos arquivos alterados, `npx vitest run` nos testes `bolha*`, `suporte-ia*`, `support*`, `admin*`, `welcome*`, `docs-tamanho` e nos de `parseUpsert`. Tudo passa.
- [ ] Depois do deploy, teste real: pessoa escreve, IA responde duas vezes seguidas (prova que o eco não a cala); dono responde; pessoa escreve de novo e a IA fica quieta; "Devolver para a Bubbly" religa.
