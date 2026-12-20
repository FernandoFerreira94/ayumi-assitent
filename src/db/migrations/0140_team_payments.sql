-- 0140 · Pagamentos da equipe (13/12/2026, plano pagamentos-equipe).
-- Só aditiva e idempotente. Número 0140 reservado de propósito: 0136-0139 são de outras branches.
-- Rollback (só depois de reverter o código): DROP INDEX payroll_closings_tenant_pro_start e
-- payroll_closings_tenant_start_legacy; recriar UNIQUE payroll_closings_tenant_start (tenant_id, period_start)
-- (falha se já houver dois fechamentos com o mesmo início); remover as colunas payroll_closings.professional_id,
-- client_ledger.payee e professionals.payroll_period. O payout_to antigo não volta (era derivado do vínculo).

ALTER TABLE professionals ADD COLUMN IF NOT EXISTS payroll_period text;
ALTER TABLE professionals DROP CONSTRAINT IF EXISTS professionals_payroll_period_check;
ALTER TABLE professionals ADD CONSTRAINT professionals_payroll_period_check
  CHECK (payroll_period IS NULL OR payroll_period IN ('weekly', 'biweekly', 'semimonthly', 'monthly'));

ALTER TABLE client_ledger ADD COLUMN IF NOT EXISTS payee text NOT NULL DEFAULT 'salon';
ALTER TABLE client_ledger DROP CONSTRAINT IF EXISTS client_ledger_payee_check;
ALTER TABLE client_ledger ADD CONSTRAINT client_ledger_payee_check CHECK (payee IN ('salon', 'professional'));

ALTER TABLE payroll_closings ADD COLUMN IF NOT EXISTS professional_id uuid REFERENCES professionals(id);
ALTER TABLE payroll_closings DROP CONSTRAINT IF EXISTS payroll_closings_tenant_start;
CREATE UNIQUE INDEX IF NOT EXISTS payroll_closings_tenant_pro_start
  ON payroll_closings (tenant_id, professional_id, period_start) WHERE professional_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payroll_closings_tenant_start_legacy
  ON payroll_closings (tenant_id, period_start) WHERE professional_id IS NULL;

-- payout_to passa a vir do vínculo (R5)
UPDATE professionals SET payout_to = CASE bond WHEN 'rent' THEN 'professional' ELSE 'salon' END
  WHERE payout_to IS DISTINCT FROM CASE bond WHEN 'rent' THEN 'professional' ELSE 'salon' END;
