-- 0112 · Parabéns automático às 9h (onda 1, Task 5): controle de quem já foi tratado no ano.
-- Numeração: o plano previa 0102; a pasta já passou de 0111. Só tabela nova; nada existente muda.
--   birthday_sends  1 linha por cliente por ano. O job reserva a linha ('sending') ANTES de enviar
--                   (INSERT ... ON CONFLICT DO NOTHING), então duas rodadas ou dois workers nunca mandam em dobro.
--                   status: sending (reservado), sent (enviado), failed (WhatsApp recusou/desconectado; vira aviso no sino).
CREATE TABLE birthday_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  year smallint NOT NULL CHECK (year BETWEEN 2000 AND 2200),
  sent_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  CONSTRAINT birthday_sends_client_year UNIQUE (tenant_id, client_id, year)
);

GRANT SELECT, INSERT, UPDATE (status, sent_at) ON birthday_sends TO app_user;
ALTER TABLE birthday_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE birthday_sends FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON birthday_sends TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
