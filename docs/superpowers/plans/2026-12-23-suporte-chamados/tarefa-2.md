# Tarefa 2: Banco

**Files:** Create `src/db/migrations/0159_support_tickets.sql`; Modify `src/db/schema.ts` (se as tabelas de suporte estiverem lá; seguir a 0157); Test `tests/db/chamados-schema.test.ts`.

**Tabelas** (colunas exatas):
```sql
CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  phone text, phone_key text,                       -- E.164 e phoneKey(); nulos se o login não tem telefone
  opened_by text REFERENCES "user"(id) ON DELETE SET NULL,
  source text NOT NULL CHECK (source IN ('whatsapp','app')),
  reason text,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting','resolved')),
  waiting_since timestamptz DEFAULT now(),
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz, confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (tenant_id IS NOT NULL OR phone_key IS NOT NULL),
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL))
);
CREATE TABLE support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  author text NOT NULL CHECK (author IN ('customer','team','system')),
  user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  external_id text UNIQUE,
  read_at timestamptz,                              -- lida pelo cliente no app (team/system)
  wa_kind text CHECK (wa_kind IN ('received','reply','ask','resolve','auto_close')),
  wa_status text NOT NULL DEFAULT 'none' CHECK (wa_status IN ('none','pending','sending','sent','failed','skipped')),
  wa_attempts int NOT NULL DEFAULT 0,
  wa_claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
```
Índices: tickets `(tenant_id, created_at desc)`, `(phone_key) where phone_key is not null`, `(status, waiting_since)`, `(opened_by)`; mensagens `(ticket_id, created_at)`, `(tenant_id)`, `(created_at) where wa_status in ('pending','sending')`.

**RLS** (as duas com ENABLE + FORCE e policy `server_owner`, como na 0157): `app_user` SELECT do próprio salão; INSERT em tickets só `source='app' AND status='open'`; INSERT em mensagens só `author='customer' AND wa_status='none'` ou `author='system' AND wa_kind='received' AND wa_status IN ('none','pending')`; `GRANT UPDATE (status, waiting_since, status_changed_at, resolved_at, confirmed_at)` em tickets e `GRANT UPDATE (read_at)` em mensagens. Sem DELETE.

**Cópia:** um ticket por salão com `support_messages`: title `Conversa anterior`, source `app`, `opened_by` e `phone` nulos, `created_at` da primeira mensagem; última do salão → `open` com `waiting_since` dela; senão `resolved` com `resolved_at` e `status_changed_at` dela. Mensagens: `salon`→`customer`, `admin`→`team`, mesmos `user_id`, `body`, `created_at`, `read_at`; `wa_status 'none'`. `support_messages` não é alterada. Cabeçalho com o rollback (DROP das duas tabelas).

- [ ] Testes: salão A não lê nem escreve em B; `app_user` não insere `team`, não insere ticket já `resolved` nem `source='whatsapp'`; não vê ticket sem salão; inserir como `app_user` devolve número ≥ 1001; `external_id` repetido é recusado; o bloco da cópia, rodado sobre dados criados no teste (ler o trecho da migration entre `-- COPIA:INICIO` e `-- COPIA:FIM`), dá um ticket aberto e um resolvido certos.
- [ ] Rodar o teste de esquema que já confere RLS em toda tabela com `tenant_id`, se existir (`git grep -l "relforcerowsecurity" tests`).
- [ ] Implementar. `pnpm typecheck`. Testes de banco no CI.
- [ ] Commit: `chamados: tabelas, RLS e conversas antigas`.
