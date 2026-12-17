-- 0151 · Teste grátis passa de 14 para 7 dias (decisão do Fernando, 17/12/2026).
-- Corte de lançamento: 07/01/2027 23:59:59.999 em São Paulo (grátis até 31/12, depois 7 dias).
-- Só recalcula quem ainda está com o fim de teste padrão de 14 dias (cortesia ou ajuste do admin não é tocado).
-- Rollback (só depois de reverter o código):
--   UPDATE tenants SET trial_ends_at = greatest(created_at + interval '14 days', timestamptz '2027-01-15 02:59:59.999+00')
--     WHERE trial_ends_at = greatest(created_at + interval '7 days', timestamptz '2027-01-08 02:59:59.999+00');
--   ALTER TABLE tenants ALTER COLUMN trial_ends_at SET DEFAULT greatest(now() + interval '14 days', timestamptz '2027-01-15 02:59:59.999+00');

UPDATE tenants
  SET trial_ends_at = greatest(created_at + interval '7 days', timestamptz '2027-01-08 02:59:59.999+00')
  WHERE trial_ends_at = greatest(created_at + interval '14 days', timestamptz '2027-01-15 02:59:59.999+00');

ALTER TABLE tenants
  ALTER COLUMN trial_ends_at SET DEFAULT greatest(now() + interval '7 days', timestamptz '2027-01-08 02:59:59.999+00');
