-- Boas-vindas: uma por estabelecimento e canal. Só o servidor (dono do banco) lê e escreve: sem GRANT para app_user.
CREATE TABLE welcome_deliveries (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  PRIMARY KEY (tenant_id, channel)
);
ALTER TABLE welcome_deliveries ENABLE ROW LEVEL SECURITY;
-- Quem já tinha conta não recebe: entra como reservado, sem envio.
INSERT INTO welcome_deliveries (tenant_id, channel)
  SELECT t.id, c.channel FROM tenants t CROSS JOIN (VALUES ('email'), ('whatsapp')) AS c(channel);
