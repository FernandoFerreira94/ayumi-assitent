-- 0178 · Comandos do dono pelo WhatsApp de suporte: número que manda, contatos salvos e pedidos.
-- Tabelas da plataforma: só o servidor (dono do banco) lê e escreve; app_user não recebe GRANT e o RLS fica
-- ligado. platform_leads tem tenant_id (preenchido no cadastro), então segue a regra das demais (como a 0157).
-- Rollback: DROP TABLE owner_wa_requests, platform_leads; ALTER TABLE platform_support_contact
--   DROP COLUMN owner_phone_e164, DROP COLUMN owner_user_id;

ALTER TABLE platform_support_contact
  ADD COLUMN owner_phone_e164 text CHECK (owner_phone_e164 ~ '^\+55[0-9]{10,11}$'),
  ADD COLUMN owner_user_id text,
  ADD CONSTRAINT platform_support_owner_pair CHECK ((owner_phone_e164 IS NULL) = (owner_user_id IS NULL));

CREATE TABLE platform_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  phone_e164 text,
  email text,
  note text CHECK (length(note) <= 300),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  grant_days int CHECK (grant_days BETWEEN 1 AND 90),
  granted_at timestamptz,
  grant_applied_at timestamptz,
  welcomed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL)
);
CREATE UNIQUE INDEX platform_leads_phone ON platform_leads (phone_e164) WHERE phone_e164 IS NOT NULL;
CREATE UNIQUE INDEX platform_leads_email ON platform_leads (lower(email)) WHERE email IS NOT NULL;
CREATE INDEX platform_leads_tenant ON platform_leads (tenant_id);

CREATE TABLE owner_wa_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id text NOT NULL UNIQUE,
  phone text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('draft', 'pending', 'done', 'canceled', 'expired')),
  result jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE UNIQUE INDEX owner_wa_requests_open ON owner_wa_requests (phone) WHERE status IN ('draft', 'pending');
CREATE INDEX owner_wa_requests_created ON owner_wa_requests (created_at);

ALTER TABLE platform_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_leads FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON platform_leads TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON platform_leads TO CURRENT_USER USING (true) WITH CHECK (true);
ALTER TABLE owner_wa_requests ENABLE ROW LEVEL SECURITY;
