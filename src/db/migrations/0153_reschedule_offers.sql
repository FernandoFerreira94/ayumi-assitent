-- 0153 · Remarcar com opções para a cliente: a profissional manda até 4 horários e a cliente responde com o número.
--   reschedule_offers          uma oferta por envio; `slots` guarda os horários [{startsAt, endsAt}] em ISO.
--   tenants.reschedule_offer_auto  true = a escolha da cliente remarca sozinha (padrão); false = só avisa a profissional.
CREATE TABLE reschedule_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  slots jsonb NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'chosen', 'expired', 'replaced')),
  chosen_index integer,
  question_at timestamptz NOT NULL DEFAULT now(),
  question_external_id text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reschedule_offers_appointment ON reschedule_offers (tenant_id, appointment_id);
CREATE INDEX reschedule_offers_open ON reschedule_offers (status, question_at);

GRANT SELECT, INSERT, UPDATE ON reschedule_offers TO app_user;
ALTER TABLE reschedule_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE reschedule_offers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON reschedule_offers TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE tenants ADD COLUMN reschedule_offer_auto boolean NOT NULL DEFAULT true;

-- tenants tem UPDATE por coluna: a nova precisa de grant próprio (Ajustes grava por withTenant)
GRANT UPDATE (reschedule_offer_auto) ON tenants TO app_user;
