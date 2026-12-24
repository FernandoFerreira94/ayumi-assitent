-- 0164 · Agente que trata os chamados: registro das falhas de envio e das investigações.
-- Só aditiva (tabelas e colunas novas, CHECK mais largo).
-- Rollback (só depois de reverter o código):
--   UPDATE support_ticket_messages SET wa_kind = 'reply' WHERE wa_kind = 'check';
--   ALTER TABLE support_ticket_messages DROP CONSTRAINT support_ticket_messages_wa_kind_check;
--   ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_wa_kind_check
--     CHECK (wa_kind IN ('received', 'reply', 'ask', 'resolve', 'auto_close'));
--   DROP TABLE support_ticket_runs; DROP TABLE message_send_failures;
--   ALTER TABLE platform_support_contact DROP COLUMN ticket_agent_since, DROP COLUMN failures_since;

-- Uma linha por horário e tipo de envio; a retenção apaga depois de 30 dias.
CREATE TABLE message_send_failures (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('booking', 'reminder', 'nudge')),
  reason text NOT NULL CHECK (reason IN ('offline', 'rejected', 'transient', 'quota')),
  attempts int NOT NULL DEFAULT 1,
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (appointment_id, kind)
);
CREATE INDEX message_send_failures_tenant ON message_send_failures (tenant_id, last_at);
CREATE INDEX message_send_failures_last ON message_send_failures (last_at);

-- app_user grava de dentro dos envios, só no próprio salão (o upsert precisa ler a linha). Sem DELETE.
GRANT SELECT, INSERT, UPDATE ON message_send_failures TO app_user;
ALTER TABLE message_send_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_send_failures FORCE ROW LEVEL SECURITY;
CREATE POLICY send_failure_read ON message_send_failures FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
-- O EXISTS impede pendurar a falha no horário de outro salão (a FK não passa pela RLS).
CREATE POLICY send_failure_write ON message_send_failures FOR INSERT TO app_user
  WITH CHECK (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM appointments a
                WHERE a.id = message_send_failures.appointment_id AND a.tenant_id = message_send_failures.tenant_id)
  );
CREATE POLICY send_failure_update ON message_send_failures FOR UPDATE TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY server_owner ON message_send_failures TO CURRENT_USER USING (true) WITH CHECK (true);

-- Investigações do agente. Só o servidor lê e escreve: sem GRANT para app_user.
CREATE TABLE support_ticket_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  trigger text NOT NULL CHECK (trigger IN ('opened', 'reply', 'reopened')),
  status text NOT NULL CHECK (status IN ('running', 'done', 'failed')),
  attempts int NOT NULL DEFAULT 1,
  result text CHECK (result IN ('resolvido', 'falta_dado', 'nada_errado', 'defeito', 'so_equipe')),
  cause text,
  findings jsonb,
  fix text CHECK (fix IN ('reenviar_confirmacoes', 'link_senha')),
  draft text,
  sent_body text,
  decision text CHECK (decision IN ('waiting', 'approved', 'edited', 'rejected', 'manual', 'superseded')),
  decided_by text,
  decided_at timestamptz,
  -- Hora da última mensagem do cliente lida: mensagem depois disso vence a sugestão
  seen_until timestamptz NOT NULL,
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cache_read_tokens int NOT NULL DEFAULT 0,
  cost_micros int NOT NULL DEFAULT 0,
  latency_ms int NOT NULL DEFAULT 0,
  prompt_version text NOT NULL DEFAULT '',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
-- Dois workers não investigam o mesmo chamado
CREATE UNIQUE INDEX support_ticket_runs_running ON support_ticket_runs (ticket_id) WHERE status = 'running';
CREATE INDEX support_ticket_runs_ticket ON support_ticket_runs (ticket_id, started_at DESC);
CREATE INDEX support_ticket_runs_started ON support_ticket_runs (started_at);

ALTER TABLE support_ticket_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_ticket_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY server_owner ON support_ticket_runs TO CURRENT_USER USING (true) WITH CHECK (true);

-- `check` = resposta que pergunta se deu certo
ALTER TABLE support_ticket_messages DROP CONSTRAINT support_ticket_messages_wa_kind_check;
ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_wa_kind_check
  CHECK (wa_kind IN ('received', 'reply', 'ask', 'resolve', 'auto_close', 'check'));

-- ticket_agent_since nulo = agente desligado; failures_since = desde quando as falhas são gravadas
ALTER TABLE platform_support_contact
  ADD COLUMN ticket_agent_since timestamptz,
  ADD COLUMN failures_since timestamptz NOT NULL DEFAULT now();
