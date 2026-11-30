-- Despesas fixas (aluguel, luz, internet…): viram um gasto do mês sozinhas na virada do mês.
-- last_month = 1º dia do último mês já lançado. O lançamento só acontece se ele for menor que o mês atual,
-- na mesma transação do insert: rodar duas vezes não duplica e apagar o gasto do mês não faz ele voltar.
CREATE TABLE recurring_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  amount_cents integer NOT NULL CHECK (amount_cents > 0 AND amount_cents < 10000000),
  category text NOT NULL CHECK (category IN ('produtos', 'aluguel', 'contas', 'equipe', 'marketing', 'outros')),
  due_day smallint NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'ended')),
  last_month date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recurring_expenses_tenant_status ON recurring_expenses (tenant_id, status);
GRANT SELECT, INSERT, UPDATE, DELETE ON recurring_expenses TO app_user;
ALTER TABLE recurring_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurring_expenses FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON recurring_expenses TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Gasto lançado por uma despesa fixa (null = lançado à mão)
ALTER TABLE expenses ADD COLUMN recurring_id uuid REFERENCES recurring_expenses(id) ON DELETE SET NULL;
CREATE INDEX expenses_recurring ON expenses (recurring_id) WHERE recurring_id IS NOT NULL;
