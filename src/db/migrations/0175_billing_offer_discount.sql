-- Proposta ao cancelar passa a ser só desconto, sem dias grátis: o registro de uso é uma linha com days = 0
-- e ends_at = starts_at (nunca conta como cortesia em curso).
-- Rollback:
--   DELETE FROM billing_courtesy_grants WHERE days = 0;
--   ALTER TABLE billing_courtesy_grants DROP CONSTRAINT billing_courtesy_grants_days_check, DROP CONSTRAINT billing_courtesy_grants_check,
--     ADD CONSTRAINT billing_courtesy_grants_days_check CHECK (days > 0), ADD CONSTRAINT billing_courtesy_grants_check CHECK (ends_at > starts_at);

ALTER TABLE billing_courtesy_grants
  DROP CONSTRAINT billing_courtesy_grants_days_check,
  DROP CONSTRAINT billing_courtesy_grants_check,
  ADD CONSTRAINT billing_courtesy_grants_days_check CHECK (days >= 0),
  ADD CONSTRAINT billing_courtesy_grants_check CHECK (ends_at >= starts_at);
