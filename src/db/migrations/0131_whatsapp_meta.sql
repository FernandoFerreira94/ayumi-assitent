-- 0131 · WhatsApp oficial (Meta Cloud API) no Empresa, parte 1 (09/12). Provedor escolhido por salão.
-- 0128 e 0129 são da venda de pacote por link (PR 414). Spec: docs/decisoes/whatsapp-oficial-empresa.md.
-- Só aditiva: whatsapp_provider nasce 'evolution' para todos (nada muda para quem usa QR code); wa_optin_at nula.
-- access_token e register_pin cifrados no app (features/google/token-crypto), nunca em texto puro nem em log.
-- A conta entra no purge dos 90 dias (não está em KEEP_TABLES) e some junto com o salão (ON DELETE CASCADE).
-- Rollback (só depois de reverter o código):
--   DROP TABLE whatsapp_meta_accounts; ALTER TABLE clients DROP COLUMN wa_optin_at;
--   ALTER TABLE tenants DROP COLUMN whatsapp_provider;

ALTER TABLE tenants
  ADD COLUMN whatsapp_provider text NOT NULL DEFAULT 'evolution' CHECK (whatsapp_provider IN ('evolution', 'meta'));

-- Consentimento para mensagem pela API oficial; null = ainda sem consentimento registrado
ALTER TABLE clients ADD COLUMN wa_optin_at timestamptz;

CREATE TABLE whatsapp_meta_accounts (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  waba_id text,
  phone_number_id text NOT NULL UNIQUE,
  display_phone text,
  access_token text NOT NULL,
  register_pin text,
  quality text,
  connected_at timestamptz,
  templates_synced_at timestamptz
);

GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_meta_accounts TO app_user;
ALTER TABLE whatsapp_meta_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_meta_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_meta_accounts TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
