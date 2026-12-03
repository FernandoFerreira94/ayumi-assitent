-- 0087 · Comprovante do sinal mandado pela cliente no WhatsApp (03/12/2026, aprovado pelo usuário).
-- Plano B do sinal (sem Mercado Pago): a imagem/PDF chega pelo webhook, o Haiku lê valor, data, ID e destinatário e
-- o sistema confirma sozinho só se tudo bater; senão a profissional decide (alerta ao abrir o app).
-- Número 0087: 0078-0080 são do plano Empresa e 0084-0086 do Mercado Pago (branches próprias).
-- A imagem fica no banco (bytea, até 8 MB): segue o RLS do estúdio, sai junto com a cliente e com o salão, e a
-- retenção apaga em 90 dias. Sem telefone nem texto da cliente aqui.
-- Rollback (só depois de reverter o código): DROP TABLE deposit_proofs;
CREATE TABLE deposit_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  message_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  mime text,
  image bytea CHECK (image IS NULL OR octet_length(image) <= 8388608),
  -- confirmed = conferido pela IA; short = pago a menos; unreadable = não deu para conferir
  -- accepted / diff_requested / dismissed = a profissional decidiu
  status text NOT NULL CHECK (status IN ('confirmed', 'short', 'unreadable', 'accepted', 'diff_requested', 'dismissed')),
  reason text,
  amount_cents integer CHECK (amount_cents IS NULL OR amount_cents >= 0),
  paid_at timestamptz,
  txn_id text CHECK (txn_id IS NULL OR length(txn_id) <= 80),
  ai_confidence real,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deposit_proofs_open ON deposit_proofs (tenant_id, created_at) WHERE resolved_at IS NULL;
CREATE INDEX deposit_proofs_appointment ON deposit_proofs (appointment_id);
CREATE INDEX deposit_proofs_client ON deposit_proofs (client_id);
CREATE INDEX deposit_proofs_txn ON deposit_proofs (tenant_id, txn_id) WHERE txn_id IS NOT NULL;
CREATE INDEX deposit_proofs_created ON deposit_proofs (created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON deposit_proofs TO app_user;
ALTER TABLE deposit_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE deposit_proofs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON deposit_proofs TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
