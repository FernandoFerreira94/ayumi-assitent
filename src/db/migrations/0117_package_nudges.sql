-- 0117 · Aviso automático do saldo do pacote (onda 1, Task 11).
-- Numeração: o plano previa 0106; a pasta já passou de 0116. Só coluna com default e tabela nova.
--   tenants.package_nudge_on  chave "Saldo do pacote" (padrão desligada); o job das 10h só roda para quem ligou.
--   package_nudges            1 linha por pacote, tipo e dia. O job reserva a linha ('sending') ANTES de enviar
--                             (INSERT ... ON CONFLICT DO NOTHING), então duas rodadas ou dois workers nunca mandam em dobro.
--                             kind: idle (parado há 30+ dias) | expiring (vence em até 15 dias).
--                             status: sending | sent | failed (falha não repete no mesmo dia; vale o intervalo de 30 dias).
ALTER TABLE tenants ADD COLUMN package_nudge_on boolean NOT NULL DEFAULT false;
GRANT UPDATE (package_nudge_on) ON tenants TO app_user;

CREATE TABLE package_nudges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_package_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('idle', 'expiring')),
  sent_on date NOT NULL,
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  CONSTRAINT package_nudges_fk FOREIGN KEY (tenant_id, client_package_id) REFERENCES client_packages (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT package_nudges_once UNIQUE (client_package_id, kind, sent_on)
);
CREATE INDEX package_nudges_pkg ON package_nudges (tenant_id, client_package_id, sent_on);

GRANT SELECT, INSERT, UPDATE (status) ON package_nudges TO app_user;
ALTER TABLE package_nudges ENABLE ROW LEVEL SECURITY;
ALTER TABLE package_nudges FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON package_nudges TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
