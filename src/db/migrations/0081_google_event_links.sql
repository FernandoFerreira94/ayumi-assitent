-- 0081 · Segmento 1 (Empresa): calendário do salão. O Google da dona recebe também os atendimentos das outras
-- profissionais. O evento na agenda da profissional do atendimento continua em appointments.google_event_id
-- (os que já existem não mudam e ganham o vínculo abaixo); cada conta Google que recebe o evento fica registrada aqui (conta → evento),
-- para atualizar, apagar e não importar de volta. Idempotente e não apaga nada.
-- A carga dos vínculos (abaixo) lê appointments, que tem FORCE RLS com políticas só para app_user: sem superusuário
-- nem BYPASSRLS ela enxergaria 0 linhas e terminaria calada sem registrar nada. Melhor falhar alto, antes de tudo.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'migration 0081 precisa rodar como superusuário ou BYPASSRLS (current_user = %)', current_user;
  END IF;
END $$;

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

-- Eventos que já existem: ficam registrados na conta Google que os tem. O caminho antigo criava o evento na conta
-- do login ligado à profissional do atendimento; sem login ligado, na da dona (profissional padrão). Hoje todo
-- salão é de uma pessoa, então é a conta da dona. Sem conta Google nenhuma: fica sem vínculo. Quem roda é
-- superusuário ou BYPASSRLS (conferido no início); o NO FORCE/FORCE abaixo só deixa a escrita explícita.
ALTER TABLE google_event_links NO FORCE ROW LEVEL SECURITY;
INSERT INTO google_event_links (appointment_id, account_user_id, event_id)
SELECT a.id, acc.user_id, a.google_event_id
FROM appointments a
CROSS JOIN LATERAL (
  SELECT m.user_id
  FROM memberships m
  JOIN account ac ON ac."userId" = m.user_id AND ac."providerId" = 'google'
  WHERE m.tenant_id = a.tenant_id AND (m.professional_id = a.professional_id OR m.role = 'owner')
  ORDER BY (m.professional_id = a.professional_id) DESC NULLS LAST, m.user_id
  LIMIT 1
) acc
WHERE a.google_event_id IS NOT NULL
ON CONFLICT (appointment_id, account_user_id) DO NOTHING;
ALTER TABLE google_event_links FORCE ROW LEVEL SECURITY;

-- Recurso: a dona recebe no Google e no link do iPhone os atendimentos de todas (padrão ligado)
ALTER TABLE tenant_features ADD COLUMN IF NOT EXISTS owner_calendar_all boolean NOT NULL DEFAULT true;
