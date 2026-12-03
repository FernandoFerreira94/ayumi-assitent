-- 0081 · Segmento 1 (Empresa): calendário do salão. O Google da dona recebe também os atendimentos das outras
-- profissionais. O evento na agenda da profissional do atendimento continua em appointments.google_event_id
-- (os que já existem não mudam); cada conta Google que recebe o evento fica registrada aqui (conta → evento),
-- para atualizar, apagar e não importar de volta. Idempotente e não apaga nada.
CREATE TABLE IF NOT EXISTS google_event_links (
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  account_user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  event_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (appointment_id, account_user_id)
);
CREATE INDEX IF NOT EXISTS google_event_links_event ON google_event_links (event_id);

-- RLS por salão via o atendimento (appointments já é isolada por salão para app_user)
GRANT SELECT, INSERT, UPDATE, DELETE ON google_event_links TO app_user;
ALTER TABLE google_event_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_event_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON google_event_links;
CREATE POLICY tenant_isolation ON google_event_links TO app_user
  USING (EXISTS (SELECT 1 FROM appointments a WHERE a.id = appointment_id))
  WITH CHECK (EXISTS (SELECT 1 FROM appointments a WHERE a.id = appointment_id));

-- Recurso: a dona recebe no Google e no link do iPhone os atendimentos de todas (padrão ligado)
ALTER TABLE tenant_features ADD COLUMN IF NOT EXISTS owner_calendar_all boolean NOT NULL DEFAULT true;
