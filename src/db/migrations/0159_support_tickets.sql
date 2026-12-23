-- 0159 · Chamados de suporte com número, e a cópia das conversas antigas (0045).
-- `support_messages` não é alterada: fica sem uso e sai em outra migration.
-- Rollback: DROP TABLE support_ticket_messages; DROP TABLE support_tickets;

-- A cópia lê `support_messages`, que tem RLS forçada só com policies do app_user: sem superusuário nem BYPASSRLS
-- ela enxergaria 0 linhas e terminaria calada. Melhor falhar alto, antes de tudo (como na 0143).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'migration 0159 precisa rodar como superusuário ou BYPASSRLS (current_user = %)', current_user;
  END IF;
END $$;

CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  -- Nulo = quem escreveu pelo WhatsApp e não tem conta; só o servidor vê
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  -- E.164 e phoneKey(); nulos se o login não tem telefone
  phone text,
  phone_key text,
  opened_by text REFERENCES "user"(id) ON DELETE SET NULL,
  source text NOT NULL CHECK (source IN ('whatsapp', 'app')),
  reason text,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting', 'resolved')),
  -- Desde quando o cliente espera a equipe; vazio se a equipe falou por último
  waiting_since timestamptz DEFAULT now(),
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (tenant_id IS NOT NULL OR phone_key IS NOT NULL),
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL))
);
CREATE INDEX support_tickets_tenant ON support_tickets (tenant_id, created_at DESC);
CREATE INDEX support_tickets_phone ON support_tickets (phone_key) WHERE phone_key IS NOT NULL;
CREATE INDEX support_tickets_queue ON support_tickets (status, waiting_since);
CREATE INDEX support_tickets_opener ON support_tickets (opened_by);

CREATE TABLE support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  author text NOT NULL CHECK (author IN ('customer', 'team', 'system')),
  user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  -- Id da mensagem no WhatsApp: webhook repetido não duplica
  external_id text UNIQUE,
  -- Lida pelo cliente no app (team/system)
  read_at timestamptz,
  wa_kind text CHECK (wa_kind IN ('received', 'reply', 'ask', 'resolve', 'auto_close')),
  -- Fila de envio pelo WhatsApp (o worker envia)
  wa_status text NOT NULL DEFAULT 'none' CHECK (wa_status IN ('none', 'pending', 'sending', 'sent', 'failed', 'skipped')),
  wa_attempts int NOT NULL DEFAULT 0,
  wa_claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_ticket_messages_ticket ON support_ticket_messages (ticket_id, created_at);
CREATE INDEX support_ticket_messages_tenant ON support_ticket_messages (tenant_id);
CREATE INDEX support_ticket_messages_user ON support_ticket_messages (user_id);
CREATE INDEX support_ticket_messages_queue ON support_ticket_messages (created_at)
  WHERE wa_status IN ('pending', 'sending');

-- app_user: só o próprio salão (linha sem salão não casa com nenhum), sem DELETE.
-- O número é IDENTITY, então o INSERT não precisa de GRANT na sequência.
-- INSERT por coluna: número, confirmação, id do WhatsApp e controle de envio são só do servidor.
GRANT SELECT ON support_tickets, support_ticket_messages TO app_user;
GRANT INSERT (tenant_id, phone, phone_key, opened_by, source, reason, title, summary, status, waiting_since)
  ON support_tickets TO app_user;
GRANT INSERT (ticket_id, tenant_id, author, user_id, body, wa_kind, wa_status) ON support_ticket_messages TO app_user;
GRANT UPDATE (status, waiting_since, status_changed_at, resolved_at, confirmed_at) ON support_tickets TO app_user;
GRANT UPDATE (read_at) ON support_ticket_messages TO app_user;

ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets FORCE ROW LEVEL SECURITY;
CREATE POLICY ticket_read ON support_tickets FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY ticket_open ON support_tickets FOR INSERT TO app_user
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND source = 'app' AND status = 'open');
CREATE POLICY ticket_update ON support_tickets FOR UPDATE TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON support_tickets TO CURRENT_USER USING (true) WITH CHECK (true);

ALTER TABLE support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_ticket_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY ticket_message_read ON support_ticket_messages FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
-- Como cliente, ou o aviso automático de recebido. O EXISTS impede pendurar mensagem no chamado de outro salão
-- (a FK não passa pela RLS).
CREATE POLICY ticket_message_write ON support_ticket_messages FOR INSERT TO app_user
  WITH CHECK (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM support_tickets t
                WHERE t.id = support_ticket_messages.ticket_id AND t.tenant_id = support_ticket_messages.tenant_id)
    AND ((author = 'customer' AND wa_status = 'none')
      OR (author = 'system' AND wa_kind = 'received' AND wa_status IN ('none', 'pending')))
  );
CREATE POLICY ticket_message_mark_read ON support_ticket_messages FOR UPDATE TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND author <> 'customer')
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND author <> 'customer');
CREATE POLICY server_owner ON support_ticket_messages TO CURRENT_USER USING (true) WITH CHECK (true);

-- Uma conversa antiga por salão vira um chamado. `opened_by` fica vazio (só a dona vê: a conversa misturava
-- autores) e nada é enviado (`wa_status` 'none'). O teste roda o trecho entre as duas marcas.
-- COPIA:INICIO
WITH conversa AS (
  SELECT tenant_id, min(created_at) AS first_at, max(created_at) AS last_at,
         (array_agg(author ORDER BY created_at DESC, id DESC))[1] = 'salon' AS unanswered
  FROM support_messages
  GROUP BY tenant_id
), novo AS (
  INSERT INTO support_tickets (tenant_id, source, title, status, waiting_since, status_changed_at, resolved_at, created_at)
  SELECT tenant_id, 'app', 'Conversa anterior',
         CASE WHEN unanswered THEN 'open' ELSE 'resolved' END,
         CASE WHEN unanswered THEN last_at END,
         CASE WHEN unanswered THEN now() ELSE last_at END,
         CASE WHEN NOT unanswered THEN last_at END,
         first_at
  FROM conversa
  ORDER BY first_at
  RETURNING id, tenant_id
)
INSERT INTO support_ticket_messages (ticket_id, tenant_id, author, user_id, body, read_at, created_at)
SELECT novo.id, m.tenant_id, CASE m.author WHEN 'salon' THEN 'customer' ELSE 'team' END,
       m.user_id, m.body, m.read_at, m.created_at
FROM support_messages m
JOIN novo ON novo.tenant_id = m.tenant_id;
-- COPIA:FIM
