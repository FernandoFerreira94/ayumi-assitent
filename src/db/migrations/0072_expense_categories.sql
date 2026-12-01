-- Categorias de gasto criadas pela dona (além das 6 padrão do código). Cada salão vê só as suas (RLS).
-- expenses.category e recurring_expenses.category guardam o id padrão ('produtos', …) ou o uuid de uma daqui.
CREATE TABLE expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 24),
  tint text NOT NULL DEFAULT 'blue' CHECK (tint IN ('green', 'blue', 'lavender', 'pink', 'orange', 'red', 'teal')),
  -- Nome de um desenho de components/ui/Icon (a ação confere a lista CUSTOM_ICONS)
  icon text NOT NULL DEFAULT 'sparkles' CHECK (icon ~ '^[a-zA-Z]{1,24}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX expense_categories_tenant_name ON expense_categories (tenant_id, lower(name));
GRANT SELECT, INSERT, UPDATE, DELETE ON expense_categories TO app_user;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON expense_categories TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Categoria: uma das padrão ou o uuid de uma criada (a ação confere se ela é do próprio salão)
ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_category_check;
ALTER TABLE expenses ADD CONSTRAINT expenses_category_check CHECK (category IN ('produtos', 'aluguel', 'contas', 'equipe', 'marketing', 'outros') OR category ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
ALTER TABLE recurring_expenses DROP CONSTRAINT IF EXISTS recurring_expenses_category_check;
ALTER TABLE recurring_expenses ADD CONSTRAINT recurring_expenses_category_check CHECK (category IN ('produtos', 'aluguel', 'contas', 'equipe', 'marketing', 'outros') OR category ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
CREATE INDEX expenses_tenant_category ON expenses (tenant_id, category);
