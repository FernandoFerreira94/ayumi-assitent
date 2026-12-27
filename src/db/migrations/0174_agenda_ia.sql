-- 0174 · Agenda automática (IA no WhatsApp), plano Individual. Só acrescenta; nada muda para quem não tem o pacote.
-- Desfazer (só depois de reverter o código): DROP das tabelas ai_* e platform_ai_agent; DROP das colunas
--   tenants.addon_agenda_ate e appointments.ai_request_at; voltar os CHECKs e o índice ao que eram.

ALTER TABLE tenants ADD COLUMN addon_agenda_ate timestamptz;

CREATE TABLE ai_agent_config (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  guests_on boolean NOT NULL DEFAULT false,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Um nível por profissional desde já: a Empresa não precisa refazer.
CREATE TABLE ai_agent_levels (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  book text NOT NULL DEFAULT 'auto' CHECK (book IN ('auto','ask','off')),
  reschedule text NOT NULL DEFAULT 'auto' CHECK (reschedule IN ('auto','ask','off')),
  cancel text NOT NULL DEFAULT 'ask' CHECK (cancel IN ('auto','ask','off')),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, professional_id)
);

CREATE TABLE ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  phone text NOT NULL,
  client_id uuid REFERENCES clients(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'ai' CHECK (state IN ('ai','human')),
  started_at timestamptz,
  replies int NOT NULL DEFAULT 0,
  reply_due_at timestamptz,
  last_in_at timestamptz,
  owner_wrote_at timestamptz,
  proposal jsonb,
  proposal_at timestamptz,
  misses int NOT NULL DEFAULT 0,
  audios int NOT NULL DEFAULT 0,
  fallback_sent boolean NOT NULL DEFAULT false,
  handoff_reason text,
  notify_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, phone),
  UNIQUE (id, tenant_id)
);
CREATE INDEX ai_conversations_due ON ai_conversations (reply_due_at) WHERE reply_due_at IS NOT NULL;
CREATE INDEX ai_conversations_notify ON ai_conversations (notify_at) WHERE notify_at IS NOT NULL;

-- Conversa de quem ainda não é cliente (apagada em 30 dias).
CREATE TABLE ai_guest_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  body text NOT NULL,
  external_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, tenant_id) REFERENCES ai_conversations (id, tenant_id) ON DELETE CASCADE,
  UNIQUE (tenant_id, external_id)
);
CREATE INDEX ai_guest_messages_conversation ON ai_guest_messages (conversation_id, created_at);

CREATE TABLE ai_usage (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  month date NOT NULL,
  conversations int NOT NULL DEFAULT 0,
  warned_at timestamptz,
  capped_at timestamptz,
  PRIMARY KEY (tenant_id, month)
);

-- Registro de execução, sem texto de conversa.
CREATE TABLE ai_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES ai_conversations(id) ON DELETE SET NULL,
  output text NOT NULL,
  tools text[] NOT NULL DEFAULT '{}',
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cache_read_tokens int NOT NULL DEFAULT 0,
  cost_micros int NOT NULL DEFAULT 0,
  latency_ms int NOT NULL DEFAULT 0,
  model text NOT NULL,
  prompt_version text NOT NULL,
  is_test boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_runs_tenant ON ai_runs (tenant_id, created_at);
CREATE INDEX ai_runs_created ON ai_runs (created_at);

GRANT SELECT, INSERT, UPDATE ON ai_agent_config TO app_user;
ALTER TABLE ai_agent_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_agent_config FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_agent_config TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON ai_agent_config TO CURRENT_USER USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE ON ai_agent_levels TO app_user;
ALTER TABLE ai_agent_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_agent_levels FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_agent_levels TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM professionals p WHERE p.id = ai_agent_levels.professional_id AND p.tenant_id = ai_agent_levels.tenant_id));
CREATE POLICY server_owner ON ai_agent_levels TO CURRENT_USER USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON ai_conversations TO app_user;
ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_conversations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_conversations TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid AND (client_id IS NULL OR EXISTS (SELECT 1 FROM clients c WHERE c.id = ai_conversations.client_id AND c.tenant_id = ai_conversations.tenant_id)));
CREATE POLICY server_owner ON ai_conversations TO CURRENT_USER USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, DELETE ON ai_guest_messages TO app_user;
ALTER TABLE ai_guest_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_guest_messages FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_guest_messages TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON ai_guest_messages TO CURRENT_USER USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE ON ai_usage TO app_user;
ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_usage FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_usage TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON ai_usage TO CURRENT_USER USING (true) WITH CHECK (true);

GRANT SELECT, INSERT ON ai_runs TO app_user;
ALTER TABLE ai_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON ai_runs TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON ai_runs TO CURRENT_USER USING (true) WITH CHECK (true);

-- Chave geral e tetos de gasto. Só o servidor lê e escreve: sem GRANT para app_user.
CREATE TABLE platform_ai_agent (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  tenant_day_micros bigint NOT NULL DEFAULT 300000,
  month_micros bigint NOT NULL DEFAULT 50000000,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_ai_agent ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_ai_agent FORCE ROW LEVEL SECURITY;
CREATE POLICY server_owner ON platform_ai_agent TO CURRENT_USER USING (true) WITH CHECK (true);

ALTER TABLE messages DROP CONSTRAINT messages_kind_check;
ALTER TABLE messages ADD CONSTRAINT messages_kind_check
  CHECK (kind IN ('manual', 'reminder', 'auto_reply', 'phone', 'client', 'waitlist', 'promo', 'ai'));

ALTER TABLE appointments DROP CONSTRAINT appointments_booked_via_check;
ALTER TABLE appointments ADD CONSTRAINT appointments_booked_via_check CHECK (booked_via IN ('public', 'ai'));
ALTER TABLE appointments ADD COLUMN ai_request_at timestamptz;

DROP INDEX appointment_events_to_notify;
CREATE INDEX appointment_events_to_notify ON appointment_events (created_at)
  WHERE notified_at IS NULL AND author_kind IN ('staff', 'ai');
