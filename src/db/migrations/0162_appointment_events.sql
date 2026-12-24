-- 0162 · Histórico do horário: cada mudança em appointments vira uma linha, com quem fez.
--   appointment_events     gravada só pela trigger; o autor vem do withTenant (app.author_*).
--   tenants.history_since  desde quando há registro: "Sem registro antes de".
-- Desfazer: DROP TRIGGER appointments_log_change ON appointments; DROP FUNCTION log_appointment_change();
--   DROP TABLE appointment_events; ALTER TABLE tenants DROP COLUMN history_since;
-- Salões que já existem ficam com a hora desta migration.
-- Vem primeiro para travar tenants antes de appointments, na ordem de quem lê o salão e depois grava horário (sem deadlock).
ALTER TABLE tenants ADD COLUMN history_since timestamptz NOT NULL DEFAULT now();

CREATE TABLE appointment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created','moved','professional_changed','confirmed','cancelled','reopened','approved','refused')),
  author_kind text NOT NULL CHECK (author_kind IN ('staff','client_link','client_whatsapp','ai','system')),
  author_user_id text,
  author_name text,
  from_starts_at timestamptz, to_starts_at timestamptz NOT NULL,
  from_professional_id uuid REFERENCES professionals(id) ON DELETE SET NULL,
  to_professional_id uuid REFERENCES professionals(id) ON DELETE SET NULL,
  from_status text, to_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz
);
CREATE INDEX appointment_events_appointment ON appointment_events (appointment_id, id);
CREATE INDEX appointment_events_tenant_created ON appointment_events (tenant_id, created_at);
CREATE INDEX appointment_events_to_notify ON appointment_events (created_at) WHERE notified_at IS NULL AND author_kind = 'staff';

GRANT SELECT, INSERT ON appointment_events TO app_user;
GRANT UPDATE (notified_at) ON appointment_events TO app_user;
ALTER TABLE appointment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON appointment_events TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE FUNCTION log_appointment_change() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  who text := coalesce(nullif(current_setting('app.author_kind', true), ''), 'system');
  what text[] := '{}';
  k text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    what := ARRAY['created'];
  ELSE
    IF NEW.starts_at IS DISTINCT FROM OLD.starts_at THEN what := array_append(what, 'moved');
    ELSIF NEW.professional_id IS DISTINCT FROM OLD.professional_id THEN what := array_append(what, 'professional_changed');
    END IF;
    IF OLD.awaiting_owner AND NOT NEW.awaiting_owner AND who = 'staff'
       AND NEW.status IN ('cancelled', 'pending_confirmation', 'confirmed') THEN
      what := array_append(what, CASE WHEN NEW.status = 'cancelled' THEN 'refused' ELSE 'approved' END);
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NEW.status = 'cancelled' THEN what := array_append(what, 'cancelled');
      ELSIF OLD.status = 'cancelled' THEN what := array_append(what, 'reopened');
      ELSIF NEW.status = 'confirmed' AND OLD.status IN ('pending_confirmation', 'reschedule_requested')
        -- O link insere e confirma na mesma transação (now() é o início dela): já é o "Marcado"
        AND NOT EXISTS (SELECT 1 FROM appointment_events e WHERE e.appointment_id = NEW.id AND e.kind = 'created' AND e.created_at = now())
        THEN what := array_append(what, 'confirmed');
      END IF;
    END IF;
  END IF;
  FOREACH k IN ARRAY what LOOP
    INSERT INTO appointment_events (tenant_id, appointment_id, kind, author_kind, author_user_id, author_name,
      from_starts_at, to_starts_at, from_professional_id, to_professional_id, from_status, to_status)
    VALUES (NEW.tenant_id, NEW.id, k, who,
      nullif(current_setting('app.author_user_id', true), ''), nullif(current_setting('app.author_name', true), ''),
      OLD.starts_at, NEW.starts_at, OLD.professional_id, NEW.professional_id, OLD.status::text, NEW.status::text);
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER appointments_log_change AFTER INSERT OR UPDATE OF starts_at, professional_id, status, awaiting_owner
  ON appointments FOR EACH ROW EXECUTE FUNCTION log_appointment_change();
