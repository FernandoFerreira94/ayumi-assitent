-- 0156 · Remarcar com opções: a cliente pode responder que nenhum dos horários serve.
--   reschedule_offers.status ganha 'declined' (a oferta fecha e a profissional é avisada para propor outros).
ALTER TABLE reschedule_offers DROP CONSTRAINT reschedule_offers_status_check;
ALTER TABLE reschedule_offers ADD CONSTRAINT reschedule_offers_status_check
  CHECK (status IN ('open', 'accepted', 'chosen', 'declined', 'expired', 'replaced'));
