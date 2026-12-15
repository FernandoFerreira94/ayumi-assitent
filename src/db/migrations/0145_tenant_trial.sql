-- 0145 · Teste grátis de 14 dias: fim do teste e marcas dos avisos, em tenants.
-- trial_ends_at: fim do teste (nunca antes de 14/01/2027 23:59:59.999 em São Paulo); contas existentes recebem
--   max(created_at + 14 dias, corte de lançamento). trial_warned_at / trial_last_day_at: avisos de 3 dias e do último dia (uma vez cada).
-- Rollback (só depois de reverter o código):
--   ALTER TABLE tenants DROP COLUMN trial_ends_at, DROP COLUMN trial_warned_at, DROP COLUMN trial_last_day_at;

ALTER TABLE tenants
  ADD COLUMN trial_ends_at timestamptz,
  ADD COLUMN trial_warned_at timestamptz,
  ADD COLUMN trial_last_day_at timestamptz;

UPDATE tenants
  SET trial_ends_at = greatest(created_at + interval '14 days', timestamptz '2027-01-15 02:59:59.999+00');

ALTER TABLE tenants
  ALTER COLUMN trial_ends_at SET DEFAULT greatest(now() + interval '14 days', timestamptz '2027-01-15 02:59:59.999+00'),
  ALTER COLUMN trial_ends_at SET NOT NULL;
