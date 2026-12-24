-- 0166 · WhatsApp oficial pela Gupshup: conta por salão e tradução dos ids de mensagem.
-- 0165 é do PR 523. Plano: docs/superpowers/plans/2026-12-24-whatsapp-gupshup-provedor.md.
-- Só aditiva: duas tabelas novas e vazias; nenhum salão muda de provedor aqui.
-- webhook_secret e app_token cifrados no app (features/google/token-crypto), nunca em texto puro nem em log.
-- As duas entram no purge dos 90 dias (não estão em KEEP_TABLES) e somem junto com o salão (ON DELETE CASCADE).
-- Rollback (só depois de reverter o código e sem salão em whatsapp_provider = 'gupshup'):
--   DROP TABLE whatsapp_gupshup_ids; DROP TABLE whatsapp_gupshup_accounts;

CREATE TABLE whatsapp_gupshup_accounts (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  app_id text NOT NULL UNIQUE,
  waba_id text,
  phone_number_id text NOT NULL UNIQUE,
  display_phone text,
  verified_name text,
  quality text,
  webhook_secret text NOT NULL,
  -- Token do app, válido por 24h; nulo até o primeiro uso
  app_token text,
  app_token_expires_at timestamptz,
  connected_at timestamptz,
  disconnected_at timestamptz,
  disconnect_reason text,
  templates_synced_at timestamptz,
  templates_notified_at timestamptz,
  app_synced_at timestamptz
);

GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_gupshup_accounts TO app_user;
ALTER TABLE whatsapp_gupshup_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_gupshup_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_gupshup_accounts TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- A resposta citada traz o id da Meta (wamid); as mensagens e o saldo guardam o da Gupshup (gs_id)
CREATE TABLE whatsapp_gupshup_ids (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  wamid text NOT NULL,
  gs_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, wamid)
);

-- A limpeza diária apaga por idade
CREATE INDEX whatsapp_gupshup_ids_created ON whatsapp_gupshup_ids (created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_gupshup_ids TO app_user;
ALTER TABLE whatsapp_gupshup_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_gupshup_ids FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_gupshup_ids TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
