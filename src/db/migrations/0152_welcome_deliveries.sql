-- Boas-vindas: uma por estabelecimento e canal. Só o servidor (dono do banco) lê e escreve: sem GRANT para app_user.
CREATE TABLE welcome_deliveries (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  PRIMARY KEY (tenant_id, channel)
);
ALTER TABLE welcome_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE welcome_deliveries FORCE ROW LEVEL SECURITY;
-- app_user não tem GRANT: a policy só mantém a regra "toda tabela com tenant_id isola por estúdio".
CREATE POLICY tenant_isolation ON welcome_deliveries TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
-- Com RLS forçada o dono também passa por policy; o servidor (dono) precisa da sua.
CREATE POLICY server_owner ON welcome_deliveries TO CURRENT_USER USING (true) WITH CHECK (true);
-- Quem já tinha conta não recebe: entra como reservado, sem envio.
INSERT INTO welcome_deliveries (tenant_id, channel)
  SELECT t.id, c.channel FROM tenants t CROSS JOIN (VALUES ('email'), ('whatsapp')) AS c(channel);
