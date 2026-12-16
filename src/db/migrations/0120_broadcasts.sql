-- 0120 · Divulgação (plano Empresa), base: autorização da cliente e a fila de envio da promoção.
-- Número alto de propósito: a main já usa 0112 e 0113. Só colunas novas anuláveis e duas tabelas novas.
--   clients.promo_consent_at / promo_consent_source   autorização para receber novidades; nasce vazia. Os dois vêm
--                                                      juntos ou nenhum. Origem: owner (a dona marcou) ou link (a cliente).
--   broadcasts                  uma divulgação: texto-modelo e estado (sending, done, cancelled).
--   broadcast_recipients        a lista fixada ao confirmar; cada linha sai uma vez (pending, sent, failed, skipped, cancelled).
ALTER TABLE clients
  ADD COLUMN promo_consent_at timestamptz,
  ADD COLUMN promo_consent_source text CHECK (promo_consent_source IN ('owner', 'link')),
  ADD CONSTRAINT clients_promo_consent_pair CHECK ((promo_consent_at IS NULL) = (promo_consent_source IS NULL));

-- A mensagem da divulgação entra na conversa como kind 'promo': amplia o CHECK de messages.kind.
ALTER TABLE messages DROP CONSTRAINT messages_kind_check;
ALTER TABLE messages ADD CONSTRAINT messages_kind_check
  CHECK (kind IN ('manual', 'reminder', 'auto_reply', 'phone', 'client', 'waitlist', 'promo'));

CREATE TABLE broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 600),
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'done', 'cancelled')),
  total integer NOT NULL CHECK (total > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE INDEX broadcasts_open ON broadcasts (tenant_id) WHERE status = 'sending';

CREATE TABLE broadcast_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  broadcast_id uuid NOT NULL,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  position integer NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped', 'cancelled')),
  sent_at timestamptz,
  FOREIGN KEY (tenant_id, broadcast_id) REFERENCES broadcasts (tenant_id, id) ON DELETE CASCADE,
  UNIQUE (broadcast_id, client_id)
);
CREATE INDEX broadcast_recipients_pending ON broadcast_recipients (broadcast_id, position) WHERE status = 'pending';

GRANT SELECT, INSERT, UPDATE (status) ON broadcasts TO app_user;
GRANT SELECT, INSERT, UPDATE (status, sent_at) ON broadcast_recipients TO app_user;
ALTER TABLE broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcasts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON broadcasts TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
ALTER TABLE broadcast_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcast_recipients FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON broadcast_recipients TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
