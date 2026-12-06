-- 0092 · Produtos (catálogo) e extrato de estoque. Estoque = soma de stock_moves.qty; não existe coluna de saldo.
-- Rollback (só se nada usar ainda): DROP INDEX IF EXISTS stock_moves_expense, stock_moves_created_by;
--   DROP TABLE IF EXISTS stock_moves; DROP TABLE IF EXISTS products;
--   DROP FUNCTION IF EXISTS stock_moves_immutable(); ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_tenant_id_id;
-- Idempotente: pode rodar de novo sem erro e sem apagar dados.
--
-- Tipos de movimento (qty é a variação do estoque; nunca zero):
--   purchase      compra (pode ter virado despesa em expenses: expense_id)
--   sale          venda (Parte 2: tab_line_ref aponta a linha da conta)
--   internal_use  uso no salão
--   loss          perda
--   count         contagem ("contei 7"): grava a diferença para o saldo
--   return        devolução (cancelou a venda)
-- Correção nunca edita nem apaga: grava outra linha com reverses_id = a original.

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  category text CHECK (category IS NULL OR length(category) BETWEEN 1 AND 24),
  -- Revenda, uso no salão ou os dois
  use_kind text NOT NULL DEFAULT 'sale' CHECK (use_kind IN ('sale', 'internal', 'both')),
  price_cents integer CHECK (price_cents IS NULL OR price_cents BETWEEN 0 AND 9999999),
  cost_cents integer CHECK (cost_cents IS NULL OR cost_cents >= 0),
  min_stock integer CHECK (min_stock IS NULL OR min_stock >= 0),
  active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Quem vende precisa de preço; uso no salão não
  CONSTRAINT products_price_for_sale CHECK (use_kind = 'internal' OR price_cents IS NOT NULL),
  CONSTRAINT products_tenant_id_id UNIQUE (tenant_id, id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON products TO app_user;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON products;
CREATE POLICY tenant_isolation ON products TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Chave composta: a compra nunca aponta para despesa de outro estúdio.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_tenant_id_id') THEN
    ALTER TABLE expenses ADD CONSTRAINT expenses_tenant_id_id UNIQUE (tenant_id, id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS stock_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('purchase', 'sale', 'internal_use', 'loss', 'count', 'return')),
  qty integer NOT NULL CHECK (qty <> 0),
  unit_cost_cents integer CHECK (unit_cost_cents IS NULL OR unit_cost_cents >= 0),
  -- Linha da conta que vendeu (Parte 2)
  tab_line_ref text,
  expense_id uuid,
  reverses_id uuid UNIQUE,
  reason text CHECK (reason IS NULL OR length(reason) <= 300),
  -- Quem lançou; null = o próprio app
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_moves_tenant_id_id UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id),
  -- Apagar o gasto no Financeiro mantém a compra, só sem o vínculo (só expense_id vira null, nunca tenant_id)
  FOREIGN KEY (tenant_id, expense_id) REFERENCES expenses (tenant_id, id) ON DELETE SET NULL (expense_id),
  FOREIGN KEY (tenant_id, reverses_id) REFERENCES stock_moves (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS stock_moves_product ON stock_moves (tenant_id, product_id, occurred_at);
-- Índices das FKs: apagar o gasto ou o usuário (SET NULL) não varre o extrato inteiro
CREATE INDEX IF NOT EXISTS stock_moves_expense ON stock_moves (tenant_id, expense_id) WHERE expense_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS stock_moves_created_by ON stock_moves (created_by) WHERE created_by IS NOT NULL;

-- Imutável para o app: sem UPDATE/DELETE no GRANT e um gatilho de reforço. O dono do banco ainda apaga em cascata
-- (excluir conta/estúdio) e anula expense_id pela FK, por isso o gatilho só barra o app_user.
CREATE OR REPLACE FUNCTION stock_moves_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'app_user' THEN
    RAISE EXCEPTION 'stock_moves é só inserção: grave uma anulação' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Em UPDATE devolver OLD cancelaria a mudança em silêncio (inclusive o SET NULL da FK do gasto)
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS stock_moves_no_change ON stock_moves;
CREATE TRIGGER stock_moves_no_change BEFORE UPDATE OR DELETE ON stock_moves
  FOR EACH ROW EXECUTE FUNCTION stock_moves_immutable();

GRANT SELECT, INSERT ON stock_moves TO app_user;
ALTER TABLE stock_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_moves FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON stock_moves;
CREATE POLICY tenant_isolation ON stock_moves TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
