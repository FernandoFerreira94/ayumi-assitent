-- 0080 · Segmento 1 (Empresa): vínculo de cada profissional (funcionária, parceira ou aluguel de espaço) e onde
-- cai o dinheiro. Idempotente (IF NOT EXISTS, checks por nome) e não apaga nada. Quem já existe fica
-- funcionária, sem comissão, com o dinheiro na conta do salão (= como sempre foi).
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS bond text NOT NULL DEFAULT 'employee';
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS commission_pct numeric(5,2);
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS salon_pct numeric(5,2);
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS salary_cents integer;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS rent_cents integer;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS rent_period text;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS payout_to text NOT NULL DEFAULT 'salon';
-- Gravado por saveTerms: o passo a passo do salão Empresa sabe se o vínculo foi salvo ao menos uma vez
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS terms_saved_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professionals_bond_check') THEN
    ALTER TABLE professionals ADD CONSTRAINT professionals_bond_check CHECK (bond IN ('employee', 'partner', 'rent'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professionals_commission_pct_check') THEN
    ALTER TABLE professionals ADD CONSTRAINT professionals_commission_pct_check CHECK (commission_pct BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professionals_salon_pct_check') THEN
    ALTER TABLE professionals ADD CONSTRAINT professionals_salon_pct_check CHECK (salon_pct BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professionals_salary_cents_check') THEN
    ALTER TABLE professionals ADD CONSTRAINT professionals_salary_cents_check CHECK (salary_cents >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professionals_rent_cents_check') THEN
    ALTER TABLE professionals ADD CONSTRAINT professionals_rent_cents_check CHECK (rent_cents >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professionals_rent_period_check') THEN
    ALTER TABLE professionals ADD CONSTRAINT professionals_rent_period_check CHECK (rent_period IN ('day', 'week', 'month'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'professionals_payout_to_check') THEN
    ALTER TABLE professionals ADD CONSTRAINT professionals_payout_to_check CHECK (payout_to IN ('salon', 'professional'));
  END IF;
END $$;
