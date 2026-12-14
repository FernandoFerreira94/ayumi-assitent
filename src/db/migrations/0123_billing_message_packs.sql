-- 0123 · Pacote de mensagens avulso (07/12): compra única no Mercado Pago (Pix ou cartão, não é assinatura).
-- Desligado: nenhuma tela de compra nem bloqueio lê esta tabela ainda. Só objeto novo.
-- valid_until = fim do ciclo seguinte ao da compra. O valor e a quantidade vêm do plans.json no servidor.
-- Escrita só do dono do banco; app_user apenas lê a própria linha (igual à 0122).
-- Rollback (só depois de reverter o código):
--   DROP TABLE billing_message_packs;

CREATE TABLE billing_message_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  pack_id text NOT NULL CHECK (pack_id IN ('msgs_500', 'msgs_1000')),
  messages integer NOT NULL CHECK (messages > 0),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  mp_payment_id text UNIQUE CHECK (mp_payment_id IS NULL OR length(mp_payment_id) <= 64),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'refunded', 'cancelled')),
  paid_at timestamptz,
  valid_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_message_packs_tenant ON billing_message_packs (tenant_id, valid_until);

GRANT SELECT ON billing_message_packs TO app_user;
ALTER TABLE billing_message_packs ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON billing_message_packs FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
