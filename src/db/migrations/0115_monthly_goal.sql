-- 0115 · Meta do mês (onda 1, Task 7): quanto a dona quer faturar por mês. Só uma coluna nova anulável.
--   tenants.monthly_goal_cents  meta em centavos (> 0 e < R$ 1.000.000); null = sem meta.
ALTER TABLE tenants
  ADD COLUMN monthly_goal_cents integer CHECK (monthly_goal_cents IS NULL OR (monthly_goal_cents > 0 AND monthly_goal_cents < 100000000));
GRANT UPDATE (monthly_goal_cents) ON tenants TO app_user;
