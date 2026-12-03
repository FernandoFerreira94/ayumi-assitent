-- 0085 · Cobranças de sinal pelo Mercado Pago (03/12) e eventos do webhook.
-- payments_online: uma cobrança por pedido de sinal; o link da cliente guarda só o hash do token.
-- payment_events: ids dos avisos do Mercado Pago já tratados (idempotência). Só o dono do banco usa (o webhook acha
-- o estabelecimento antes de entrar no withTenant, como o do WhatsApp).
-- client_ledger.external_id: um lançamento por pagamento do Mercado Pago ('mp:<id>', anulação 'mp:<id>:refund').
-- Rollback (só depois de reverter o código):
--   DROP TABLE payments_online; DROP TABLE payment_events; ALTER TABLE client_ledger DROP COLUMN external_id;
CREATE TABLE payments_online (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL,
  client_id uuid NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'paid', 'expired', 'mismatch', 'refunded', 'cancelled')),
  method text CHECK (method IS NULL OR method IN ('pix', 'cartao')),
  link_token_hash text NOT NULL UNIQUE,
  mp_payment_id text UNIQUE,
  pix_qr text,
  pix_qr_base64 text,
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id)
);
-- Uma cobrança aberta por horário
CREATE UNIQUE INDEX payments_online_open ON payments_online (appointment_id) WHERE status = 'open';
CREATE INDEX payments_online_tenant ON payments_online (tenant_id, created_at);

GRANT SELECT, INSERT, UPDATE ON payments_online TO app_user;
ALTER TABLE payments_online ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments_online FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON payments_online TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE TABLE payment_events (
  id text PRIMARY KEY CHECK (length(id) <= 200),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

ALTER TABLE client_ledger ADD COLUMN external_id text UNIQUE CHECK (external_id IS NULL OR length(external_id) <= 120);
