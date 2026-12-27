# Tarefa 1: Banco, acesso e chaves

**Files**
- Create: `src/db/migrations/0174_agenda_ia.sql`, `src/features/agenda-ia/{access.ts,config.ts,limits.ts,platform.ts}`, `src/features/admin/{agenda-ia-actions.ts,ui/AgendaIaCard.tsx}`
- Modify: `src/db/schema.ts`, `src/db/author.ts` (`export const AI: ChangeAuthor = { kind: "ai" }`), `src/features/messaging/store.ts` (`MessageKind` ganha `"ai"`), `src/app/admin/suporte/page.tsx`, `src/features/admin/ui/SubscriberSheet.tsx`
- Test: `tests/db/agenda-ia-config.test.ts`, `tests/unit/agenda-ia-limits.test.ts`

**Migration** (só acrescenta; tabelas com `tenant_id` levam GRANT, RLS forçada e `tenant_isolation` como na 0155)

| Tabela ou coluna | Conteúdo |
|---|---|
| `ai_agent_config` | `tenant_id` PK, `enabled` false, `guests_on` false, `updated_by`, `updated_at` |
| `ai_agent_levels` | PK (`tenant_id`, `professional_id`), `book`, `reschedule`, `cancel` CHECK (`auto`,`ask`,`off`), padrão `auto`/`auto`/`ask`, `updated_by`, `updated_at` |
| `ai_conversations` | `id`, `tenant_id`, `phone` (E.164 canônico), `client_id` nulo (cascade), `state` (`ai`,`human`), `started_at`, `replies`, `reply_due_at`, `last_in_at`, `owner_wrote_at`, `proposal` jsonb, `proposal_at`, `misses`, `audios`, `fallback_sent`, `handoff_reason`, `notify_at`, `created_at`; UNIQUE (`tenant_id`,`phone`); índice parcial em `reply_due_at` e outro em `notify_at` |
| `ai_guest_messages` | conversa de quem não é cliente: `id`, `tenant_id`, `conversation_id` (cascade), `direction`, `body`, `external_id`, `created_at`; UNIQUE (`tenant_id`,`external_id`) |
| `ai_usage` | PK (`tenant_id`, `month` date), `conversations`, `warned_at`, `capped_at` |
| `ai_runs` | `tenant_id`, `conversation_id` (set null), `output`, `tools` text[], tokens, `cost_micros`, `latency_ms`, `model`, `prompt_version`, `is_test`, `created_at`; sem texto; app_user só INSERT e SELECT |
| `platform_ai_agent` | linha única (`id` boolean PK CHECK true), `enabled` false, `tenant_day_micros` 300000, `month_micros` 50000000, `updated_by`; sem grant para app_user |
| `tenants.addon_agenda_ate` | timestamptz nulo = sem prazo; vencido conta como sem o pacote |
| `messages_kind_check` | acrescenta `'ai'` |
| `appointments_booked_via_check` | vira `IN ('public','ai')`; tipo no schema `"public" \| "ai"` |
| `appointments.ai_request_at` | timestamptz: pedido de remarcar ou cancelar feito pela IA |
| `appointment_events_to_notify` | recriar com `author_kind IN ('staff','ai')` |

**Produces**
```ts
// access.ts
type AgentAccess = "none" | "locked" | "ready"; // none: Empresa ou só consulta; locked: sem o pacote
agentAccess(tenantId: string): Promise<AgentAccess>;
agentRuns(tenantId: string): Promise<boolean>; // ready + enabled + chave geral; erro de leitura = false
// config.ts
type Level = "auto" | "ask" | "off"; type Levels = { book: Level; reschedule: Level; cancel: Level };
loadAgentConfig(tx, tenantId): Promise<{ enabled: boolean; guestsOn: boolean; levels: Levels; rules: string }>;
saveAgentConfig(tx, tenantId, userId, patch: Partial<{ enabled; guestsOn; levels: Partial<Levels>; rules }>): Promise<void>;
// limits.ts
AGENT_LIMITS; // valores das Global Constraints
billingMonth(now: Date): string; // 1º dia do mês em São Paulo
openWindow(tx, tenantId, conversationId, now): Promise<"ok" | "capped">; // conta a conversa uma vez a cada 24 h, atômico
overBudget(tenantId, now): Promise<boolean>; // soma de ai_runs do dia e do mês
```
`ready` = Individual sem `read_only_since`/`closed_at` e (`tenants.addon_agenda_automatica` ou assinatura viva com `auto_agenda`). O recado usa `tenants.ai_rules`.

- [ ] **1. Testes (falham):**
  - conta nova é `locked`; com o addon é `ready`; addon vencido é `locked`; Empresa com addon é `none`; conta em só consulta é `none`
  - `agentRuns` é falso faltando qualquer uma das quatro condições e quando a leitura lança erro
  - primeira ativação com `public_needs_ok` cria `book: "ask"`; ligar de novo não muda o nível escolhido
  - 150ª conversa devolve `ok` e a 151ª `capped`; duas aberturas simultâneas da mesma conversa contam 1; mês vira à meia-noite de São Paulo
  - conta B não lê nenhuma das tabelas da conta A; `app_user` não altera `addon_agenda_automatica`
- [ ] **2. Rodar:** `pnpm vitest run tests/db/agenda-ia-config.test.ts tests/unit/agenda-ia-limits.test.ts`. Esperado: FAIL.
- [ ] **3. Migration, schema e os quatro arquivos.** Rodar de novo. Esperado: PASS.
- [ ] **4. Painel do dono:** `setAgentAddonAdminAction({ tenantId, on, amount?, unit? })` na folha do assinante (`unit`: `days` ou `months`, 1 a 730 dias ou 1 a 24 meses; sem `amount` = sem prazo; desligar zera o prazo) e `setAgentPlatformAdminAction({ on })` em Suporte, com o gasto do mês. As duas passam por `requireAdmin` e `logAdminAccess`. Teste: quem não é admin recebe recusa e nada muda.
- [ ] **5. Commit:** `Agenda automática: banco, acesso e chaves`
