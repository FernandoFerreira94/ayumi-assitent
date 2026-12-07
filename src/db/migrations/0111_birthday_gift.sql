-- 0111 · Presente de aniversário (onda 1, Task 4): desconto no próximo serviço da cliente que fez aniversário.
-- Numeração: o plano previa 0101, mas a pasta já tem 0110 (aniversário) e 0093–0109 estão reservadas por outras frentes.
-- Só colunas novas anuláveis ou com default e uma tabela nova; nada existente muda.
--   tenants.birthday_offer_pct   % do presente (5 a 50); null = oferta desligada.
--   tenants.birthday_offer_days  quantos dias o presente vale depois do parabéns (7 a 90).
--   tenants.birthday_auto_send   chave do parabéns automático das 9h (o envio é da Task 5; aqui só a coluna).
--   birthday_gifts               1 presente por cliente por ano; pct e valid_until ficam gravados no dia em que a dona
--                                autorizou. appointment_id = horário que usa o presente agora; cancelar/faltar devolve (null).
--   appointments.birthday_gift_id  presente aplicado neste horário (histórico mesmo se o horário cancelar).
ALTER TABLE tenants
  ADD COLUMN birthday_offer_pct smallint CHECK (birthday_offer_pct IS NULL OR birthday_offer_pct BETWEEN 5 AND 50),
  ADD COLUMN birthday_offer_days smallint NOT NULL DEFAULT 30 CHECK (birthday_offer_days BETWEEN 7 AND 90),
  ADD COLUMN birthday_auto_send boolean NOT NULL DEFAULT false;
GRANT UPDATE (birthday_offer_pct, birthday_offer_days, birthday_auto_send) ON tenants TO app_user;

CREATE TABLE birthday_gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  year smallint NOT NULL CHECK (year BETWEEN 2000 AND 2200),
  pct smallint NOT NULL CHECK (pct BETWEEN 5 AND 50),
  valid_until date NOT NULL,
  appointment_id uuid REFERENCES appointments(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_id, year)
);
CREATE INDEX birthday_gifts_appointment ON birthday_gifts (appointment_id) WHERE appointment_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE (appointment_id) ON birthday_gifts TO app_user;
ALTER TABLE birthday_gifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE birthday_gifts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON birthday_gifts TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE appointments ADD COLUMN birthday_gift_id uuid;
ALTER TABLE appointments ADD CONSTRAINT appointments_birthday_gift_fk
  FOREIGN KEY (tenant_id, birthday_gift_id) REFERENCES birthday_gifts (tenant_id, id);
CREATE INDEX appointments_birthday_gift ON appointments (birthday_gift_id) WHERE birthday_gift_id IS NOT NULL;
