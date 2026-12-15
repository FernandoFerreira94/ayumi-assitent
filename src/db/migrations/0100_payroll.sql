-- 0100 · Fechamento e pagamento da equipe (06/12/2026, plano seg2b-fechamento).
-- Só aditiva e idempotente. Número 0100 reservado de propósito: 0088-0099 são de outras branches.
-- Rollback (só depois de reverter o código): remover payroll_receipts, payroll_adjustments, payroll_lines e
-- payroll_closings (nessa ordem) e as colunas payroll_period/payroll_anchor (tenant_features) e
-- payout_method/payout_details (professionals).

ALTER TABLE tenant_features
  ADD COLUMN IF NOT EXISTS payroll_period text NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS payroll_anchor date;
ALTER TABLE tenant_features DROP CONSTRAINT IF EXISTS tenant_features_payroll_period_check;
ALTER TABLE tenant_features ADD CONSTRAINT tenant_features_payroll_period_check
  CHECK (payroll_period IN ('weekly', 'biweekly', 'semimonthly', 'monthly'));

ALTER TABLE professionals
  ADD COLUMN IF NOT EXISTS payout_method text,
  ADD COLUMN IF NOT EXISTS payout_details text;
ALTER TABLE professionals DROP CONSTRAINT IF EXISTS professionals_payout_method_check;
ALTER TABLE professionals ADD CONSTRAINT professionals_payout_method_check
  CHECK (payout_method IS NULL OR payout_method IN ('pix', 'cash', 'transfer', 'other'));
ALTER TABLE professionals DROP CONSTRAINT IF EXISTS professionals_payout_details_check;
ALTER TABLE professionals ADD CONSTRAINT professionals_payout_details_check
  CHECK (payout_details IS NULL OR char_length(payout_details) <= 200);

CREATE TABLE IF NOT EXISTS payroll_closings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT now(),
  closed_by text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled')),
  CONSTRAINT payroll_closings_tenant_start UNIQUE (tenant_id, period_start)
);

CREATE TABLE IF NOT EXISTS payroll_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  closing_id uuid NOT NULL REFERENCES payroll_closings(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals(id),
  bond text NOT NULL,
  appointments integer NOT NULL,
  received_cents integer NOT NULL,
  share_cents integer NOT NULL,
  rent_cents integer NOT NULL,
  salary_cents integer,
  adjust_cents integer NOT NULL,
  total_cents integer NOT NULL,
  direction text NOT NULL CHECK (direction IN ('pay', 'receive')),
  detail jsonb NOT NULL,
  status text NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'paid')),
  paid_at timestamptz,
  paid_by text,
  paid_method text,
  note text CHECK (note IS NULL OR char_length(note) <= 200),
  CONSTRAINT payroll_lines_closing_professional UNIQUE (closing_id, professional_id)
);
CREATE INDEX IF NOT EXISTS payroll_lines_tenant_professional ON payroll_lines (tenant_id, professional_id);

CREATE TABLE IF NOT EXISTS payroll_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals(id),
  closing_id uuid REFERENCES payroll_closings(id),
  amount_cents integer NOT NULL CHECK (amount_cents <> 0),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 80),
  source text NOT NULL CHECK (source IN ('manual', 'correction')),
  origin_closing_id uuid,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Uma correção por (fechamento de origem, profissional, fechamento que a absorveu)
CREATE UNIQUE INDEX IF NOT EXISTS payroll_adjustments_correction_once
  ON payroll_adjustments (origin_closing_id, professional_id, closing_id) WHERE source = 'correction';
CREATE INDEX IF NOT EXISTS payroll_adjustments_pending
  ON payroll_adjustments (tenant_id, professional_id) WHERE closing_id IS NULL;

CREATE TABLE IF NOT EXISTS payroll_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  line_id uuid NOT NULL REFERENCES payroll_lines(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes bytea NOT NULL,
  size integer NOT NULL CHECK (size <= 2097152),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payroll_receipts_line ON payroll_receipts (line_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON payroll_closings, payroll_lines, payroll_adjustments, payroll_receipts TO app_user;

ALTER TABLE payroll_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_closings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payroll_closings;
CREATE POLICY tenant_isolation ON payroll_closings TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE payroll_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payroll_lines;
CREATE POLICY tenant_isolation ON payroll_lines TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE payroll_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_adjustments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payroll_adjustments;
CREATE POLICY tenant_isolation ON payroll_adjustments TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE payroll_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_receipts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payroll_receipts;
CREATE POLICY tenant_isolation ON payroll_receipts TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
