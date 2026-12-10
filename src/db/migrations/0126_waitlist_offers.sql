-- 0126 · Lista de espera: avisos de horário aberto (onda 2, Task 4).
-- Numeração: o plano previa 0119; a main já tem 0121, outro PR usa 0122-0124 e a 0125_waitlist é desta branch. Só tabela nova.
--   waitlist_offers   um registro por (entrada, horário) já avisado no celular. O UNIQUE é o que impede o job de
--                     avisar de novo a cada rodada do worker: o INSERT ... ON CONFLICT DO NOTHING decide quem é novo.
CREATE TABLE waitlist_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL REFERENCES waitlist_entries(id) ON DELETE CASCADE,
  slot_start timestamptz NOT NULL,
  notified_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entry_id, slot_start)
);
CREATE INDEX waitlist_offers_tenant ON waitlist_offers (tenant_id, slot_start);

GRANT SELECT, INSERT ON waitlist_offers TO app_user;
ALTER TABLE waitlist_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE waitlist_offers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON waitlist_offers TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
