-- 0171 · Últimas ações: o histórico do horário passa a registrar concluído (done), falta (no_show) e
-- reabertura (resumed), e ganha os índices da lista "o que eu fiz".
-- `resumed` também marca o confirmado que a EQUIPE devolve a "aguardando confirmação" sem mover nem trocar de
-- profissional (desfazer "Confirmou" tem refazer). O reinício do aviso de remarcação roda sem autor e não registra.
-- Os tipos novos ficam fora de SCHEDULE_KINDS: não avisam no sino nem no celular.
-- Desfazer: recriar log_appointment_change() como na 0162; DELETE FROM appointment_events WHERE kind IN ('done','no_show','resumed');
--   voltar o CHECK de kind da 0162; DROP INDEX appointment_events_author, client_ledger_author;
ALTER TABLE appointment_events DROP CONSTRAINT appointment_events_kind_check;
ALTER TABLE appointment_events ADD CONSTRAINT appointment_events_kind_check
  CHECK (kind IN ('created','moved','professional_changed','confirmed','cancelled','reopened','approved','refused','done','no_show','resumed'));

CREATE OR REPLACE FUNCTION log_appointment_change() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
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
      ELSIF NEW.status = 'done' THEN what := array_append(what, 'done');
      ELSIF NEW.status = 'no_show' THEN what := array_append(what, 'no_show');
      ELSIF OLD.status IN ('done', 'no_show') THEN what := array_append(what, 'resumed');
      -- Voltar a aguardar: só pela equipe e sozinho (junto de 'moved' é a remarcação, que já diz tudo)
      ELSIF NEW.status = 'pending_confirmation' AND OLD.status = 'confirmed' AND who = 'staff' AND cardinality(what) = 0
        -- Trocar o cliente também volta a aguardar: desfazer confirmaria o horário para quem não respondeu
        AND NEW.client_id IS NOT DISTINCT FROM OLD.client_id
        THEN what := array_append(what, 'resumed');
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

CREATE INDEX appointment_events_author ON appointment_events (tenant_id, author_user_id, created_at DESC) WHERE author_kind = 'staff';
CREATE INDEX client_ledger_author ON client_ledger (tenant_id, created_by, created_at DESC) WHERE kind = 'payment';
