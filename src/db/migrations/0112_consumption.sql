-- 0112 · Consumo de produtos no atendimento: o que foi usado/vendido no horário e a receita do serviço.
-- Rollback (só se nada usar ainda): DROP FUNCTION IF EXISTS stock_author_name(text); DROP INDEX IF EXISTS stock_moves_appointment;
--   ALTER TABLE stock_moves DROP CONSTRAINT IF EXISTS stock_moves_appointment_fk;
--   ALTER TABLE stock_moves DROP COLUMN IF EXISTS appointment_id;
--   DROP TABLE IF EXISTS service_products; DROP TABLE IF EXISTS appointment_products;
-- Idempotente: pode rodar de novo sem erro e sem apagar dados.
--
-- appointment_products.kind  client = cobrado do cliente (vira linha da conta, Parte 2)
--                            salon  = só baixa de estoque ("uso interno")
-- appointment_products.state pending (lançado, ainda sem efeito) | debited (Salão baixou) | charged (Cliente pago) | cancelled
-- Sem DELETE para o app: desfazer = state 'cancelled' (e estorno em stock_moves, que já é só inserção).

CREATE TABLE IF NOT EXISTS appointment_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL,
  product_id uuid NOT NULL,
  qty integer NOT NULL CHECK (qty BETWEEN 1 AND 99),
  kind text NOT NULL CHECK (kind IN ('client', 'salon')),
  origin text NOT NULL CHECK (origin IN ('manual', 'recipe')),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'debited', 'charged', 'cancelled')),
  -- Quem lançou; null = o próprio app ou usuário apagado
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id)
);
-- Um lançamento ativo por produto e tipo em cada horário
CREATE UNIQUE INDEX IF NOT EXISTS appointment_products_active_uq
  ON appointment_products (tenant_id, appointment_id, product_id, kind) WHERE state <> 'cancelled';
CREATE INDEX IF NOT EXISTS appointment_products_product ON appointment_products (tenant_id, product_id);
CREATE INDEX IF NOT EXISTS appointment_products_created_by ON appointment_products (created_by) WHERE created_by IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON appointment_products TO app_user;
ALTER TABLE appointment_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON appointment_products;
CREATE POLICY tenant_isolation ON appointment_products TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Receita do serviço: sugestão que pré-marca a folha de concluir (nunca lança sozinha).
CREATE TABLE IF NOT EXISTS service_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_id uuid NOT NULL,
  product_id uuid NOT NULL,
  qty integer NOT NULL CHECK (qty BETWEEN 1 AND 99),
  kind text NOT NULL DEFAULT 'salon' CHECK (kind IN ('client', 'salon')),
  CONSTRAINT service_products_uq UNIQUE (tenant_id, service_id, product_id),
  FOREIGN KEY (tenant_id, service_id) REFERENCES services (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS service_products_product ON service_products (tenant_id, product_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON service_products TO app_user;
ALTER TABLE service_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON service_products;
CREATE POLICY tenant_isolation ON service_products TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- Vínculo do extrato com o horário (quem baixou, por quê). Só coluna nova: o gatilho de imutabilidade segue valendo.
ALTER TABLE stock_moves ADD COLUMN IF NOT EXISTS appointment_id uuid;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_moves_appointment_fk') THEN
    ALTER TABLE stock_moves ADD CONSTRAINT stock_moves_appointment_fk
      FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS stock_moves_appointment ON stock_moves (tenant_id, appointment_id) WHERE appointment_id IS NOT NULL;
-- Baixa dupla: quem barra é appointment_products_active_uq (um lançamento ativo por produto/tipo) + a trava do estúdio.
-- Um índice único em stock_moves por (horário, produto) impediria lançar de novo depois de desfazer, porque a
-- linha original continua lá ao lado do estorno.

-- Nome de quem lançou, para o extrato do produto. app_user não lê a tabela "user" (e-mails de todos os estúdios):
-- esta função devolve só o nome, e só de quem mexeu no estoque do estúdio da sessão.
CREATE OR REPLACE FUNCTION stock_author_name(uid text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.name FROM "user" u
  WHERE u.id = uid
    AND EXISTS (
      SELECT 1 FROM stock_moves m
      WHERE m.created_by = u.id AND m.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    )
$$;
REVOKE ALL ON FUNCTION stock_author_name(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stock_author_name(text) TO app_user;
