-- 0157 · Agente de suporte e vendas no WhatsApp (estrutura).
-- Tabelas da plataforma (sem salão): só o servidor (dono do banco) lê e escreve. app_user não recebe GRANT
-- e o RLS fica ligado sem política, então ele não vê nada (mesmo padrão da 0111).
-- Rollback: DROP das 3 tabelas novas, das 2 colunas de bolha_contacts e de platform_support_contact.agent_enabled; DROP FUNCTION support_unaccent.

CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() não é IMMUTABLE; o wrapper permite usá-lo em índice.
CREATE OR REPLACE FUNCTION support_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

CREATE TABLE support_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  body text NOT NULL,
  keywords text[] NOT NULL DEFAULT '{}',
  audience text NOT NULL DEFAULT 'todos' CHECK (audience IN ('todos', 'dono', 'interessado')),
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_articles_keywords ON support_articles USING gin (keywords);
CREATE INDEX support_articles_fts ON support_articles
  USING gin (to_tsvector('portuguese', support_unaccent(title || ' ' || body)));

CREATE TABLE support_ai_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
  output text NOT NULL CHECK (output IN ('template', 'reply', 'handoff', 'fallback')),
  tools text[] NOT NULL DEFAULT '{}',
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cache_read_tokens int NOT NULL DEFAULT 0,
  cost_micros int NOT NULL DEFAULT 0,
  latency_ms int NOT NULL DEFAULT 0,
  prompt_version text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_ai_runs_created ON support_ai_runs (created_at);
CREATE INDEX support_ai_runs_tenant ON support_ai_runs (tenant_id);

-- Código de 6 dígitos para vincular um número desconhecido ao estúdio (só o hash é guardado).
CREATE TABLE support_email_codes (
  phone text PRIMARY KEY,
  email text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE bolha_contacts
  ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE SET NULL,
  ADD COLUMN verified_email_at timestamptz;

ALTER TABLE support_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_ai_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_email_codes ENABLE ROW LEVEL SECURITY;

-- Tabelas com tenant_id seguem a regra geral (RLS forçada + policy por estúdio), como na 0152:
-- app_user continua sem GRANT, e o servidor (dono) precisa da própria policy.
ALTER TABLE support_ai_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON support_ai_runs TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON support_ai_runs TO CURRENT_USER USING (true) WITH CHECK (true);
ALTER TABLE bolha_contacts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON bolha_contacts TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON bolha_contacts TO CURRENT_USER USING (true) WITH CHECK (true);

-- Chave da IA de suporte, ligada pelo admin (Admin › Suporte). Desligada = conversa de vendas de hoje.
ALTER TABLE platform_support_contact ADD COLUMN IF NOT EXISTS agent_enabled boolean NOT NULL DEFAULT false;
