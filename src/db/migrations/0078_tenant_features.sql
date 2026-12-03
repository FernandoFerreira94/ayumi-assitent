-- 0078 · Segmento 1 (Empresa): recursos do salão, plano sem trava e quem criou a cliente.
-- Idempotente (IF NOT EXISTS, políticas recriadas, backfill que só sobe para 'empresa') e não apaga nada.

-- 1) Recursos que a dona liga e desliga (Ajustes > Recursos). Uma linha por salão; sem linha = padrões no código.
CREATE TABLE IF NOT EXISTS tenant_features (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  commission_enabled boolean NOT NULL DEFAULT false,
  professional_sees_all_clients boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_features TO app_user;
ALTER TABLE tenant_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_features FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_features;
CREATE POLICY tenant_isolation ON tenant_features TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- 2) Plano do salão (sem trava até a cobrança) e o adicional Agenda automática (ligado à mão no /admin).
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'individual';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS addon_agenda_automatica boolean NOT NULL DEFAULT false;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenants_plan_check') THEN
    ALTER TABLE tenants ADD CONSTRAINT tenants_plan_check CHECK (plan IN ('individual', 'empresa'));
  END IF;
END $$;
-- O salão vira Empresa sozinho ao ter a 2ª profissional ativa (createProfessional/activateProfessional).
GRANT UPDATE (plan) ON tenants TO app_user;

-- Backfill: quem já tem 2+ profissionais ativas é Empresa. Só sobe; nunca volta para individual.
UPDATE tenants t SET plan = 'empresa'
WHERE t.plan = 'individual'
  AND (SELECT count(*) FROM professionals p WHERE p.tenant_id = t.id AND p.active) >= 2;

-- 3) Quem criou a cliente: a profissional (recorte "clientes da profissional"). Dona e gerente gravam null.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS created_by_professional_id uuid REFERENCES professionals(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS clients_created_by_professional ON clients (created_by_professional_id)
  WHERE created_by_professional_id IS NOT NULL;
