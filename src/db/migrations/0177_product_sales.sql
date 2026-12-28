-- 0177 · Venda de produtos (avulsa ou junto do atendimento), com cobrança por QR.
-- Rollback (só se nenhuma venda existir): ALTER TABLE client_ledger DROP COLUMN IF EXISTS sale_id;
--   DELETE FROM payments_online WHERE sale_id IS NOT NULL;
--   ALTER TABLE payments_online DROP CONSTRAINT IF EXISTS payments_online_sale_client, DROP CONSTRAINT IF EXISTS payments_online_target_chk,
--     DROP COLUMN IF EXISTS sale_id, ALTER COLUMN client_id SET NOT NULL;
--   ALTER TABLE payments_online ADD CONSTRAINT payments_online_target_chk CHECK ((appointment_id IS NULL) <> (client_package_id IS NULL));
--   ALTER TABLE payments_online DROP CONSTRAINT IF EXISTS payments_online_kind_check;
--   ALTER TABLE payments_online ADD CONSTRAINT payments_online_kind_check CHECK (kind IN ('deposit', 'balance', 'package', 'package_balance'));
--   DROP INDEX IF EXISTS stock_moves_sale_once; DROP TABLE IF EXISTS product_sale_items; DROP TABLE IF EXISTS product_sales;
-- Só adições e idempotente: pode rodar de novo sem erro e sem apagar dados.

CREATE TABLE IF NOT EXISTS product_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid,
  appointment_id uuid,
  status text NOT NULL CHECK (status IN ('awaiting', 'paid', 'cancelled', 'expired', 'review', 'refunded')),
  method text NOT NULL CHECK (method IN ('qr_mp', 'pix_key', 'pix', 'dinheiro', 'cartao')),
  products_cents integer NOT NULL CHECK (products_cents >= 0),
  discount_cents integer NOT NULL DEFAULT 0,
  service_cents integer NOT NULL DEFAULT 0 CHECK (service_cents >= 0),
  total_cents integer NOT NULL CHECK (total_cents > 0),
  -- Taxa do cartão só sobre a parte dos produtos (a do serviço fica no extrato)
  fee_cents integer NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  request_key uuid NOT NULL,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  cancelled_at timestamptz,
  CONSTRAINT product_sales_tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT product_sales_request UNIQUE (tenant_id, request_key),
  CONSTRAINT product_sales_total CHECK (total_cents = products_cents - discount_cents + service_cents),
  CONSTRAINT product_sales_discount CHECK (discount_cents BETWEEN 0 AND products_cents),
  CONSTRAINT product_sales_paid_at CHECK (status <> 'paid' OR paid_at IS NOT NULL),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id) ON DELETE SET NULL (client_id),
  FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE SET NULL (appointment_id)
);
CREATE INDEX IF NOT EXISTS product_sales_paid ON product_sales (tenant_id, paid_at);
CREATE INDEX IF NOT EXISTS product_sales_created ON product_sales (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS product_sales_client ON product_sales (tenant_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS product_sales_appointment ON product_sales (tenant_id, appointment_id) WHERE appointment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS product_sales_author ON product_sales (created_by) WHERE created_by IS NOT NULL;
-- Dois QR Codes nunca cobram o mesmo restante
CREATE UNIQUE INDEX IF NOT EXISTS product_sales_open_service ON product_sales (tenant_id, appointment_id)
  WHERE status = 'awaiting' AND service_cents > 0;

CREATE TABLE IF NOT EXISTS product_sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL,
  product_id uuid NOT NULL,
  -- Nome, preço e custo do momento da venda
  name text NOT NULL,
  qty integer NOT NULL CHECK (qty BETWEEN 1 AND 999),
  unit_cents integer NOT NULL CHECK (unit_cents >= 0),
  unit_cost_cents integer CHECK (unit_cost_cents IS NULL OR unit_cost_cents >= 0),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES product_sales (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS product_sale_items_sale ON product_sale_items (tenant_id, sale_id);
CREATE INDEX IF NOT EXISTS product_sale_items_product ON product_sale_items (tenant_id, product_id);

GRANT SELECT, INSERT, UPDATE ON product_sales TO app_user;
GRANT SELECT, INSERT ON product_sale_items TO app_user;
ALTER TABLE product_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_sales FORCE ROW LEVEL SECURITY;
ALTER TABLE product_sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_sale_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON product_sales;
CREATE POLICY tenant_isolation ON product_sales TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
DROP POLICY IF EXISTS tenant_isolation ON product_sale_items;
CREATE POLICY tenant_isolation ON product_sale_items TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- A segunda baixa do mesmo item é impossível
CREATE UNIQUE INDEX IF NOT EXISTS stock_moves_sale_once ON stock_moves (tenant_id, tab_line_ref)
  WHERE kind = 'sale' AND tab_line_ref IS NOT NULL AND reverses_id IS NULL;

-- Cobrança: tipo 'sale', sem cliente (o cliente fica só na venda), uma por venda
ALTER TABLE payments_online ADD COLUMN IF NOT EXISTS sale_id uuid;
ALTER TABLE payments_online ALTER COLUMN client_id DROP NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payments_online_sale_fk') THEN
    ALTER TABLE payments_online ADD CONSTRAINT payments_online_sale_fk
      FOREIGN KEY (tenant_id, sale_id) REFERENCES product_sales (tenant_id, id) ON DELETE CASCADE;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS payments_online_sale ON payments_online (sale_id) WHERE sale_id IS NOT NULL;
ALTER TABLE payments_online DROP CONSTRAINT IF EXISTS payments_online_kind_check;
ALTER TABLE payments_online ADD CONSTRAINT payments_online_kind_check
  CHECK (kind IN ('deposit', 'balance', 'package', 'package_balance', 'sale'));
ALTER TABLE payments_online DROP CONSTRAINT IF EXISTS payments_online_target_chk;
ALTER TABLE payments_online ADD CONSTRAINT payments_online_target_chk
  CHECK (num_nonnulls(appointment_id, client_package_id, sale_id) = 1);
ALTER TABLE payments_online DROP CONSTRAINT IF EXISTS payments_online_sale_client;
ALTER TABLE payments_online ADD CONSTRAINT payments_online_sale_client
  CHECK ((client_id IS NULL) = (sale_id IS NOT NULL));

ALTER TABLE client_ledger ADD COLUMN IF NOT EXISTS sale_id uuid;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'client_ledger_sale_fk') THEN
    ALTER TABLE client_ledger ADD CONSTRAINT client_ledger_sale_fk
      FOREIGN KEY (tenant_id, sale_id) REFERENCES product_sales (tenant_id, id) ON DELETE SET NULL (sale_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS client_ledger_sale ON client_ledger (tenant_id, sale_id) WHERE sale_id IS NOT NULL;

-- Devolver OLD num UPDATE cancelava em silêncio o SET NULL das FKs (mesmo ajuste do 0092 no estoque).
-- O app_user continua sem poder alterar ou apagar.
CREATE OR REPLACE FUNCTION client_ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'app_user' THEN
    RAISE EXCEPTION 'client_ledger é só inserção: grave uma anulação' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;
