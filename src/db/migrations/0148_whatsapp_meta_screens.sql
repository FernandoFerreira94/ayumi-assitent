-- 0148 · WhatsApp oficial (Meta), parte 2: estado dos modelos e da conexão. Depois da 0131.
-- Só aditiva. disconnected_at preenchido = a Meta encerrou o acesso: o salão segue no provedor, mas nada sai.
-- Os modelos entram no purge dos 90 dias (não estão em KEEP_TABLES) e somem junto com o salão.
-- Rollback (só depois de reverter o código):
--   DROP TABLE whatsapp_meta_templates;
--   ALTER TABLE whatsapp_meta_accounts DROP COLUMN disconnected_at, DROP COLUMN disconnect_reason,
--     DROP COLUMN app_synced_at, DROP COLUMN templates_notified_at, DROP COLUMN verified_name;

ALTER TABLE whatsapp_meta_accounts
  ADD COLUMN disconnected_at timestamptz,
  ADD COLUMN disconnect_reason text,
  ADD COLUMN app_synced_at timestamptz,
  ADD COLUMN templates_notified_at timestamptz,
  ADD COLUMN verified_name text;

CREATE TABLE whatsapp_meta_templates (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key text NOT NULL,
  status text NOT NULL,
  category text,
  rejected_reason text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_meta_templates TO app_user;
ALTER TABLE whatsapp_meta_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_meta_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_meta_templates TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
