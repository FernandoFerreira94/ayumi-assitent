# Admin repaginado Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** /admin mostra uso por estabelecimento (mensagens por finalidade, custo na API oficial, funções, IA), com menu novo (avatar + menu lateral no celular) e código do admin lembrado por aparelho por 30 dias.

**Architecture:** Três PRs em sequência, cada um mergeável sozinho. PR-A (dados): `messages.purpose`, `ai_usage`, consultas e constantes de custo. PR-B (acesso): aparelho confiável do admin + `trustDevice` no login. PR-C (telas): casca/menu, Visão geral, Estabelecimentos com folha. Consultas no padrão de `src/features/admin/usage.ts` (dono do banco, `requireAdmin()` primeiro).

**Tech Stack:** Next.js (app router, server components), Drizzle + Postgres, Better Auth 1.7.18 (`twoFactor`), vaul (folhas), Vitest (unit + `tests/db`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-admin-repaginado-design.md` (prancha aprovada: `/mnt/project-files/admin-repaginado/prancha-admin.html`, cópia em `docs/superpowers/specs/assets/2026-12-04-prancha-admin.html` na Task 0).

## Global Constraints

- Banco de teste SEMPRE (`tests/db-guard.ts`); `.env.local` = PRODUÇÃO, nunca usar.
- Migrations: conferir a última em `src/db/migrations` antes de criar (esperado: 0092, 0093, 0094). Só aditivas, com comentário de cabeçalho como `0091_payments_online_kind.sql`. Tabela nova de plataforma sem GRANT para `app_user` (como `0041_admin_access.sql`); coluna nova em tabela com RLS herda os grants da tabela.
- Admin: nenhum dado de cliente final; só contagens, nome do estabelecimento e da dona.
- Custos num lugar só (`src/features/admin/costs.ts`): `WHATSAPP_BRL_PER_MSG = 0.035`; `HAIKU_USD_PER_MTOK = { input: 0.1, output: 0.5 }` (Haiku 5.5, prompts até 100K, platform.claude.com, 04/12/2026); `USD_BRL = 5.5`.
- Mês = `?mes=YYYY-MM` via `src/features/admin/month.ts`; SQL com o limite de mês de São Paulo usado em `usage.ts`.
- Mensagem do sistema = `direction='out' and kind<>'phone' and coalesce(delivery,'')<>'failed'` (regra do PR #329).
- UI: ações em folha/diálogo, nunca página; números grandes `font-brand` com `HIGHLIGHT`; ícone de cartão com fundo cheio e ícone branco (`IconTile`); fonte ≥ 16px em campos; loading/erro/vazio visíveis; textos neutros pt-BR.
- Commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Ao fim de cada PR, atualizar `docs/modulos/admin.md` (e `whatsapp.md` no PR-A).

## Review Focus

- Mensagem do sistema sem `purpose` (chamada esquecida) aparece como "Outras", nunca some da conta.
- Estabelecimento sem nenhuma mensagem/IA no mês: folha mostra zeros e o cartão de IA some (não quebra divisão por zero na média por agendamento: mostra "—").
- Cookie de aparelho de OUTRO usuário admin (ou token vencido/apagado) não libera o painel.
- `?id=` de estabelecimento inexistente ou `?mes=` inválido: folha não abre / mês atual, sem erro 500.
- Gravar `ai_usage` falhando (banco fora) não derruba a classificação da resposta nem a leitura do comprovante.

---

## PR-A: dados

### Task 0: Prancha no repositório
- [x] Prancha já copiada para `docs/superpowers/specs/assets/2026-12-04-prancha-admin.html`.

### Task 1: Finalidade de cada mensagem

**Files:**
- Create: `src/db/migrations/0092_message_purpose.sql` (`ALTER TABLE messages ADD COLUMN purpose text CHECK (purpose IN ('booking','reminder','deposit','reschedule','cancel','reply','ai','manual'))`)
- Modify: `src/db/schema.ts` (`messages.purpose`), `src/features/messaging/store.ts`, e as chamadas listadas abaixo
- Test: `tests/db/message-purpose.test.ts`, `tests/unit/message-purpose-callers.test.ts`

**Interfaces:**
- Produces: `export type MessagePurpose = "booking" | "reminder" | "deposit" | "reschedule" | "cancel" | "reply" | "ai" | "manual"` em `store.ts`; `NewMessage.purpose?: MessagePurpose | null`. O upsert do eco (PR #329) também copia `purpose` (`excluded.purpose`).

Mapa das chamadas (`recordMessage` de saída do sistema):
| Arquivo | purpose |
|---|---|
| `reminders/core.ts` | `reminder`; ramo `sendDepositDue` → `deposit` |
| `reminders/nudge.ts` | `reminder`; ramo de sinal pendente → `deposit` |
| `messaging/actions.ts` | `manual` |
| `messaging/cancel-send.ts` | `cancel` |
| `messaging/deposit-send.ts` | `deposit` |
| `messaging/pending.ts` | `reply` |
| `messaging/booking-send.ts` 1º (`asReminder ? reminder : booking`), 2º (Pix) | `booking`/`reminder`; `deposit` |
| `messaging/reschedule-send.ts` | `reschedule` |
| `messaging/inbound.ts` `sendAutoReply` | `reply` |
| `messaging/appointment-messages.ts` (reenvio pelo cartão) | a finalidade da mensagem reenviada (`booking`, `reminder` ou `deposit`) |
| `deposit-proofs/core.ts` (2) | `deposit` |
| `payments/charge-actions.ts` | `deposit` |
| `payments/unpaid-warning.ts` | `deposit` |
| `inbound.ts` `phone` e `in` | sem purpose |

- [ ] **Step 1: failing tests.** `message-purpose.test.ts`: `recordMessage(... kind:"reminder", purpose:"reminder")` grava `purpose='reminder'`; eco `phone` depois assumido por `recordMessage(... purpose:"cancel")` fica `purpose='cancel'`. `message-purpose-callers.test.ts` (unit, lê os fontes com `fs`): todo `recordMessage(` com `direction: "out"` fora de `kind: "phone"` tem `purpose:` no mesmo objeto (regex no trecho até o `})` seguinte) — protege contra chamada nova esquecida.
- [ ] **Step 2:** `pnpm vitest run tests/db/message-purpose.test.ts tests/unit/message-purpose-callers.test.ts` → FAIL.
- [ ] **Step 3:** migration + schema + tipo + mapa acima. Aplicar a migration no banco de teste (`pnpm db:migrate` com `DATABASE_URL` do teste).
- [ ] **Step 4:** mesmos testes + `tests/db/whatsapp-inbound.test.ts tests/db/message-echo.test.ts tests/db/message-delivery.test.ts` → PASS.
- [ ] **Step 5:** commit `feat(mensagens): grava a finalidade de cada mensagem do sistema`.

### Task 2: Uso de IA

**Files:**
- Create: `src/db/migrations/0093_ai_usage.sql` (`ai_usage(id uuid pk default gen_random_uuid(), tenant_id uuid null references tenants on delete cascade, feature text not null check in ('reply_classify','date_pref','deposit_proof','owner_notice'), model text not null, input_tokens int not null, output_tokens int not null, created_at timestamptz not null default now())`, índice `(tenant_id, created_at)`, sem GRANT a `app_user`), `src/features/ai/usage.ts`
- Modify: `src/db/schema.ts`, `src/features/messaging/classify.ts` (`classifyReply`, `extractDatePref`), `src/features/deposit-proofs/read.ts` (`readProof`), `src/features/owner-notices/ai.ts`, e quem chama essas funções (passa `tenantId`)
- Test: `tests/db/ai-usage.test.ts`; ajustar testes existentes que mockam o cliente Anthropic para devolver `usage: { input_tokens, output_tokens }`

**Interfaces:**
- Produces: `recordAiUsage(u: { tenantId: string | null; feature: AiFeature; model: string; inputTokens: number; outputTokens: number }): Promise<void>` (roda com `getDb()` como plataforma; `try/catch` → `log("warn","ai_usage_record_failed", errCode(e))`, nunca lança). `classifyReply(text, rules, tenantId?)`, `extractDatePref(text, today, tenantId?)`, `readProof(file, hints, tenantId?)`: novo último parâmetro opcional.

- [ ] **Step 1: failing test** `ai-usage.test.ts`: com cliente Anthropic mockado (`usage: {input_tokens: 120, output_tokens: 30}`), `classifyReply("sim", null, T)` grava 1 linha `{feature:'reply_classify', input_tokens:120, output_tokens:30, tenant_id:T}`; com `recordAiUsage` falhando (tabela renomeada no teste ou mock do db lançando) `classifyReply` ainda devolve o veredito.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** `pnpm vitest run tests/db/ai-usage.test.ts tests/db/whatsapp-inbound.test.ts tests/db/deposit-proof.test.ts` → PASS.
- [ ] **Step 5:** commit `feat(ia): registra o uso de IA por estabelecimento`.

### Task 3: Consultas e custos do admin

**Files:**
- Create: `src/features/admin/costs.ts`, `src/features/admin/detail.ts` (server-only), `src/features/admin/detail-rules.ts` (puro)
- Modify: nenhum arquivo existente além de exports; `usage.ts` já tem o que o cartão usa (`systemMsgsMonth`)
- Test: `tests/unit/admin-costs.test.ts`, `tests/db/admin-detail.test.ts`

**Interfaces:**
- Produces (`costs.ts`): `whatsappCostBRL(msgs: number): number`; `aiCostBRL(input: number, output: number): number`; `formatBRL` reaproveitado de `@/lib/dates`.
- Produces (`detail-rules.ts`): `type PurposeCounts = Record<MessagePurpose | "other", number>`; `purposeRows(c: PurposeCounts): { key; label; count }[]` na ordem Agendamento, Lembretes (1º e 2º), Sinal (pedido, cobrança, recebido), Remarcação e cancelamento (soma `reschedule`+`cancel`), Respostas automáticas, Respostas da IA, Manual pelo app, Outras (só se > 0).
- Produces (`detail.ts`):
  - `getTenantDetail(tenantId: string, month: string): Promise<TenantDetail | null>` com `{ salonName, ownerName, createdAt, lastSeenAt, whatsapp, mpConnected, members, msgs: { byPurpose: PurposeCounts, system, failed, phone, received }, features: { appts, clients, expenses, depositsPaid, packagesSold, proofsRead }, ai: { calls, inputTokens, outputTokens } }`.
  - `getPlatformBreakdown(month: string): Promise<{ byPurpose: PurposeCounts; phone: number; features: TenantDetail["features"]; ai: TenantDetail["ai"] }>`.
  - `getAttention(now: Date): Promise<Attention[]>` com `Attention = { kind: "whatsapp_off" | "idle" | "support" | "unclear"; title: string; detail: string; href: string }`; `whatsapp_off` = sem instância e com agendamento no mês; `idle` = último uso > 7 dias (reusa `idleSalons`); `support` = `unreadSupportCount() > 0`; `unclear` = grupos sem rótulo de `listUnclear()`.
- Definições: `expenses` = despesas criadas no mês; `depositsPaid` = `payments_online` pagos no mês; `packagesSold` = `client_packages` criados no mês; `proofsRead` = `deposit_proofs` criados no mês; `clients` = clientes não anonimizados; `members` = `memberships` do tenant; `mpConnected` = existe `payment_accounts` do tenant com `status = 'active'`.

- [ ] **Step 1: failing tests.** `admin-costs.test.ts`: `whatsappCostBRL(63)` = 2.205; `aiCostBRL(1_000_000, 0)` = 0.55. `admin-detail.test.ts`: tenant com 2 `reminder`, 1 `booking`, 1 `phone`, 1 `reminder` `failed`, 1 sistema sem purpose, 1 `ai_usage` → `msgs.byPurpose.reminder=2, booking=1, other=1, system=4, failed=1, phone=1`; `ai.calls=1`; `getTenantDetail("00000000-0000-0000-0000-000000000000", m)` → null; mensagem do mês passado não conta.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar (cada função `await requireAdmin()` primeiro). **Step 4:** → PASS. Rodar `pnpm typecheck`.
- [ ] **Step 5:** commit `feat(admin): uso detalhado por estabelecimento e custos`. Push, PR "feat(admin): dados de uso por finalidade e IA", CI verde, merge (autorizado), apagar branch.

## PR-B: código lembrado por 30 dias

### Task 4: Aparelho confiável do admin

**Files:**
- Create: `src/db/migrations/0094_admin_trusted_device.sql` (`admin_trusted_device(id uuid pk, user_id text not null references "user"(id) on delete cascade, token_hash text not null unique, created_at timestamptz default now(), last_used_at timestamptz default now(), expires_at timestamptz not null)`, sem GRANT a `app_user`), `src/features/admin/trusted-device.ts`
- Modify: `src/features/admin/step-up-rules.ts` (`TRUSTED_DEVICE_DAYS = 30`), `src/features/admin/guard.ts`, `src/features/admin/actions.ts` (`verifyAdminCode`, `endOtherSessions`), `src/features/retention/run.ts`, `src/app/login/LoginForm.tsx`, `docs/modulos/admin.md`
- Test: `tests/db/admin-trusted-device.test.ts`, `tests/unit/admin-step-up.test.ts` (se existir; senão novo)

**Interfaces:**
- Produces: `ADMIN_DEVICE_COOKIE = "bubbly_admin_device"`; `trustThisDevice(userId: string): Promise<void>` (token = 32 bytes `crypto.randomBytes` base64url; grava `sha256` hex; cookie httpOnly, secure em produção, sameSite lax, path `/admin`, maxAge 30 dias, via `cookies()` do next/headers); `isTrustedDevice(userId: string): Promise<boolean>` (lê cookie, confere hash + user + `expires_at > now()`, atualiza `last_used_at`); `forgetOtherDevices(userId: string): Promise<number>` (apaga todos do usuário menos o do cookie atual).
- `guard.ts`: se o step-up da sessão não está fresco e `isTrustedDevice(userId)` → `recordStepUp(sessionId, userId)` e segue; senão `/admin/verificar`. ATENÇÃO: `recordStepUp` grava no banco a partir do guard (antes era só leitura); `cache` do React mantém uma vez por requisição.
- `verifyAdminCode` OK → `trustThisDevice(userId)`. Texto da tela de verificação: "Este aparelho fica liberado por 30 dias."
- `endOtherSessions` também chama `forgetOtherDevices`.
- `LoginForm`: `authClient.twoFactor.verifyTotp({ code, trustDevice: true })` e `verifyBackupCode({ code, trustDevice: true })`; texto "Este aparelho não vai pedir o código por 30 dias."
- Retenção: apagar `admin_trusted_device` com `expires_at < now()`.

- [ ] **Step 1: failing tests.** Aparelho confiável do usuário A libera sessão nova de A sem código (guard não redireciona e grava step-up); cookie de A não libera B; token vencido não libera; `forgetOtherDevices` mantém o atual e apaga o resto; `isStepUpFresh` segue 7 dias (não mudou). Mockar `next/headers` `cookies()` como em `tests/db/admin-guard.test.ts`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `pnpm vitest run tests/db/admin-trusted-device.test.ts tests/db/admin-guard.test.ts tests/db/admin-access.test.ts` → PASS.
- [ ] **Step 5:** commit `feat(admin): lembra o aparelho por 30 dias`; push, PR, CI, merge, apagar branch.

## PR-C: telas

### Task 5: Casca e menu

**Files:**
- Modify: `src/features/admin/ui/AdminNav.tsx`, `src/features/admin/ui/AdminShell.tsx`
- Create: `src/features/admin/ui/AdminDrawer.tsx` (client), `src/features/admin/ui/SubTabs.tsx`, `src/features/admin/nav.ts` (dados do menu, puro)
- Test: `tests/unit/admin-nav.test.ts`, `tests/e2e/admin.spec.ts` (ajustar)

**Interfaces:**
- `nav.ts`: `ADMIN_GROUPS: { label: "Negócio" | "Atendimento" | "Conta"; items: { href; label; icon; match: string[] }[] }[]` com Visão geral (`/admin`), Estabelecimentos (`/admin/estabelecimentos`, match também `/admin/uso`), Cobrança (`/admin/assinantes`, match `/admin/assinantes`, `/admin/pagamentos`), Atendimento (`/admin/suporte`, match suporte, avisos, respostas, feedback), Segurança (`/admin/seguranca`). `isActive(pathname, item): boolean`. `COBRANCA_TABS`, `ATENDIMENTO_TABS` para `SubTabs`.
- `AdminShell` ganha `tabs?: "cobranca" | "atendimento"` e mostra `SubTabs` (chips com `aria-current`, contador de suporte não lido e de respostas sem rótulo).
- Celular (`md:hidden`): cabeçalho com avatar (iniciais do usuário, selo ☰, ponto vermelho se `supportUnread + unclearOpen > 0`), título da tela, "Área administrativa", selo "🛡 Admin". `AdminDrawer` = vaul `direction="left"`, conteúdo conforme prancha (nome, "Admin · área administrativa", grupos, badge, "Voltar ao meu Painel", Sair via `SideNavSignOut`). Desktop: menu lateral atual reagrupado + selo "Admin · só você vê".
- [ ] **Step 1:** test unit `isActive("/admin/pagamentos", cobranca) === true`, `isActive("/admin", estabelecimentos) === false`; e2e: no viewport 390, tocar no avatar abre o menu e "Estabelecimentos" navega.
- [ ] **Step 2-4:** FAIL → implementar → PASS (`pnpm vitest run tests/unit/admin-nav.test.ts`, `pnpm test:e2e tests/e2e/admin.spec.ts --trace off`).
- [ ] **Step 5:** commit `feat(admin): menu em grupos e avatar com menu lateral no celular`.

### Task 6: Visão geral

**Files:** Modify `src/app/admin/page.tsx`; Create `src/features/admin/ui/AttentionCard.tsx`, `src/features/admin/ui/PurposeBar.tsx`, `src/features/admin/ui/TopFeatures.tsx`.
- 4 `KpiCard`: Estabelecimentos (nota "N usaram nos últimos 7 dias"); Agendamentos (criados no mês, `vsPrev`); Mensagens do sistema (nota "no mês · X por agendamento", "—" sem agendamento); Custo se fosse API oficial (`tone="wait"`, nota "no mês · R$0,035 por mensagem"). `AttentionCard` não renderiza com lista vazia. `PurposeBar` (barra empilhada + legenda com números; texto "Fora da conta: N digitadas no próprio celular"; tabela `sr-only`). Manter `MonthBars` de agendamentos; trocar "Estabelecimentos novos em 12 meses" e as listas Novos/Parados por `TopFeatures` (Agendar, Lançamentos no Financeiro, Sinais pelo Mercado Pago, Leituras da IA, Pacotes vendidos; zero em cinza). `BillingPending` sai da Visão geral (fica em Cobrança).
- [ ] Test unit de `PurposeBar` (larguras somam 100%, legenda omite zeros) e snapshot leve de `AttentionCard` vazio = null. Commit `feat(admin): visão geral com custo e finalidade`.

### Task 7: Estabelecimentos e folha

**Files:** Create `src/app/admin/estabelecimentos/page.tsx`, `src/features/admin/ui/TenantList.tsx` (client: busca sem acento com `filters.ts`, chips de ordem), `src/features/admin/ui/TenantSheet.tsx` (vaul, padrão `SubscriberSheet`); Modify `src/app/admin/uso/page.tsx` → `redirect("/admin/estabelecimentos")`; `src/features/admin/audit.ts` (`view_tenant`, target = id).
- Cartão: avatar com inicial, nome, "dona · desde dd/mm", último uso (verde/âmbar > 7 dias), números (agend., msgs do sistema, custo), selos (WhatsApp ok/desligado, "N pelo celular" cinza se > 0).
- Folha (`?id=`, `?mes=`): cabeçalho, alternar Este mês/Mês passado (links), custo do mês (caixa lavanda), "Mensagens do sistema · N" com `purposeRows` + Falhas + "Digitadas no celular (fora da conta)" em cinza, Funções usadas (grade 2 colunas com `IconTile`), IA (chamadas e custo; some se 0), Conta (WhatsApp, último uso, pessoas, Mercado Pago). `getTenantDetail` null → folha não abre e `toast` "Estabelecimento não encontrado".
- Estados: `loading.tsx` com skeleton; erro com botão Tentar de novo (`error.tsx` já existe).
- [ ] Tests: unit da ordenação/busca; e2e abre a folha de um estabelecimento do seed e vê "Mensagens do sistema". Commit `feat(admin): estabelecimentos com folha de uso`.

### Task 8: Fechamento
- [ ] Prints celular 390 e desktop 1440 de Visão geral, Estabelecimentos, folha e menu aberto em `/mnt/project-files/admin-repaginado/telas/` (ou pasta do PC `Projetos\bubbly\admin-repaginado\telas`).
- [ ] `docs/modulos/admin.md` (telas, menu, purpose, ai_usage, aparelho confiável). Suíte completa, typecheck, lint. PR "feat(admin): repaginado", CI verde, merge, apagar branch.
