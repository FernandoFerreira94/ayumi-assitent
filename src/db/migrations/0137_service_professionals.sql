-- Serviços por profissional (Empresa): o serviço diz quem faz ("Todas" ou escolhidas) e quem aluga o
-- espaço tem serviços próprios. Só adiciona: serviço que já existe continua de todas e sem dona.
ALTER TABLE services
  ADD COLUMN assign_all boolean NOT NULL DEFAULT true,
  -- RESTRICT: apagar a profissional não pode levar junto os serviços dela
  ADD COLUMN owner_professional_id uuid REFERENCES professionals(id) ON DELETE RESTRICT;

CREATE TABLE service_professionals (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  -- NULL = igual ao serviço; 0 = cortesia
  price_cents integer CHECK (price_cents >= 0 AND price_cents < 10000000),
  duration_min integer CHECK (duration_min BETWEEN 15 AND 480 AND duration_min % 15 = 0),
  PRIMARY KEY (service_id, professional_id)
);
CREATE INDEX service_professionals_pro ON service_professionals (tenant_id, professional_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON service_professionals TO app_user;
ALTER TABLE service_professionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_professionals FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON service_professionals TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
