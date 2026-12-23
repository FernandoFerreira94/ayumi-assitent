# Tarefa 2: tabela `wa_usage` e provedor `gupshup` sem porta

**Files:** Create `src/db/migrations/0160_wa_usage.sql`, `tests/db/wa-usage-schema.test.ts`. Modify `src/db/schema.ts`, `src/features/messaging/provider.ts`, `tests/unit/messaging-provider.test.ts`.

**Interfaces (produz):** tabela Drizzle `waUsage`; `WaTenant["provider"]` passa a `"evolution" | "meta" | "gupshup"`; `tenants.whatsappProvider` com o mesmo tipo.

**Tabela** (seguir o cabeçalho, o GRANT e a policy da `0123_billing_message_packs.sql`):

| coluna | tipo |
|---|---|
| `id` | uuid PK |
| `tenant_id` | uuid NOT NULL, FK `tenants` ON DELETE CASCADE |
| `kind` | text NOT NULL CHECK in (`notice`, `marketing`) |
| `units` | integer NOT NULL CHECK > 0 |
| `franchise` | integer NOT NULL CHECK >= 0 (franquia do plano na hora do envio) |
| `status` | text NOT NULL CHECK in (`reserved`, `sent`, `released`) |
| `external_id` | text |
| `created_at` | timestamptz NOT NULL DEFAULT now() |

Índices: `(tenant_id, created_at)` e `(tenant_id, external_id) WHERE external_id IS NOT NULL`. `app_user` só com SELECT das próprias linhas; quem escreve é o dono do banco. Na mesma migration, trocar o CHECK de `tenants.whatsapp_provider` para aceitar `gupshup` (o Postgres o nomeou `tenants_whatsapp_provider_check`; confirmar no banco local).

- [ ] **Step 1: testes que falham.**
  - `wa-usage-schema.test.ts` (padrão de `tests/db/whatsapp-meta-provider.test.ts`, com `assertTestDatabase`): `app_user` do salão A lê só as linhas de A; `insert` e `update` como `app_user` são recusados; `whatsapp_provider = 'gupshup'` é aceito e `'outro'` é recusado.
  - `messaging-provider.test.ts`: salão `gupshup` com `instance: "velha"` e Evolution configurada: `messagingForTenant` devolve `null`, `isWhatsAppConnected` devolve `false` e `adminForTenant` devolve `null`. Ele nunca pode sair pela Evolution.
- [ ] **Step 2:** rodar os dois arquivos, FAIL.
- [ ] **Step 3:** implementar migration, schema e provider. `toWaTenant` lança `Error("wa_provider_unknown")` para valor fora dos três: provedor desconhecido deixa de cair na Evolution.
- [ ] **Step 4:** aplicar a migration no banco `_test` e rodar os dois arquivos mais `tests/db/billing-purge.test.ts` (a tabela nova entra na limpeza sozinha), PASS. `pnpm typecheck`.
- [ ] **Step 5:** commit `feat(messaging): tabela de uso do WhatsApp pago e provedor gupshup sem envio`.
