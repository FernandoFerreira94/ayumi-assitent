-- 0134 · Lista de espera: oferta do horário pelo WhatsApp.
-- A oferta passa a ter etapa (stage): 'notified' é o aviso antigo (só push para a dona); as demais acompanham a
-- conversa com a cliente. service_ids fica nulo nas linhas antigas (guardam o conjunto de serviços ofertado).
-- O worker/webhook agora atualizam a linha, então app_user ganha UPDATE.
ALTER TABLE waitlist_offers
  ADD COLUMN stage text NOT NULL DEFAULT 'notified',
  ADD COLUMN question_at timestamptz,
  ADD COLUMN question_external_id text,
  ADD COLUMN deposit_cents integer,
  ADD COLUMN service_ids uuid[],
  ADD COLUMN appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  ADD COLUMN answered_at timestamptz,
  ADD CONSTRAINT waitlist_offers_stage_check CHECK (stage IN
    ('notified','offered','declined','ask_day','accepted','taken','kept','changed','removed','handoff'));

CREATE INDEX waitlist_offers_open ON waitlist_offers (tenant_id, stage, question_at);

GRANT UPDATE ON waitlist_offers TO app_user;

-- Mensagens da conversa da lista de espera ganham o próprio tipo.
ALTER TABLE messages DROP CONSTRAINT messages_kind_check;
ALTER TABLE messages ADD CONSTRAINT messages_kind_check
  CHECK (kind IN ('manual', 'reminder', 'auto_reply', 'phone', 'client', 'waitlist', 'promo'));
