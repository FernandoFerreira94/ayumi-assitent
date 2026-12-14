-- 0136 · Horário fixo nos planos (docs/superpowers/specs/2026-12-13-horario-fixo-design.md). Aditiva.
--   fixed_slots        a regra: cliente + pacote + serviços, dia da semana, horário e de quantas em quantas semanas.
--                      O robô diário mantém marcadas as próximas 4 semanas. `ended_at` encerra (nada é apagado).
--                      `renew_notified_at`: a dona já foi avisada de que o pacote acabou (uma vez só).
--   appointments       fixed_slot_id = o horário nasceu de um horário fixo; fixed_date = a data da série que ele
--                      cumpre (remarcar só este muda starts_at, não fixed_date: o robô não marca de novo).
--                      Os dois UNIQUE valem para qualquer status, então dia cancelado não volta e duas rodadas
--                      do robô não duplicam.
--   fixed_slot_misses  data que o robô não marcou (ocupado, bloqueado ou fora do expediente). O UNIQUE é o que
--                      impede avisar a dona duas vezes (INSERT ... ON CONFLICT DO NOTHING).
CREATE TABLE fixed_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  client_package_id uuid,
  service_ids uuid[] NOT NULL CHECK (cardinality(service_ids) BETWEEN 1 AND 5),
  -- 0 = domingo
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  time text NOT NULL CHECK (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  every_weeks smallint NOT NULL CHECK (every_weeks IN (1, 2, 4)),
  starts_on date NOT NULL,
  renew_notified_at timestamptz,
  ended_at timestamptz,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, client_package_id) REFERENCES client_packages (tenant_id, id)
);
CREATE INDEX fixed_slots_tenant ON fixed_slots (tenant_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX fixed_slots_one_per_package ON fixed_slots (client_package_id) WHERE ended_at IS NULL;

ALTER TABLE appointments ADD COLUMN fixed_slot_id uuid;
ALTER TABLE appointments ADD COLUMN fixed_date date;
ALTER TABLE appointments ADD CONSTRAINT appointments_fixed_slot_fk
  FOREIGN KEY (tenant_id, fixed_slot_id) REFERENCES fixed_slots (tenant_id, id);
ALTER TABLE appointments ADD CONSTRAINT appointments_fixed_slot_start UNIQUE (fixed_slot_id, starts_at);
ALTER TABLE appointments ADD CONSTRAINT appointments_fixed_slot_date UNIQUE (fixed_slot_id, fixed_date);

CREATE TABLE fixed_slot_misses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  fixed_slot_id uuid NOT NULL,
  on_date date NOT NULL,
  reason text NOT NULL CHECK (reason IN ('busy', 'blocked', 'closed')),
  resolved_at timestamptz,
  UNIQUE (fixed_slot_id, on_date),
  FOREIGN KEY (tenant_id, fixed_slot_id) REFERENCES fixed_slots (tenant_id, id) ON DELETE CASCADE
);

GRANT SELECT, INSERT, UPDATE ON fixed_slots TO app_user;
GRANT SELECT, INSERT, UPDATE ON fixed_slot_misses TO app_user;

ALTER TABLE fixed_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE fixed_slots FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON fixed_slots TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE fixed_slot_misses ENABLE ROW LEVEL SECURITY;
ALTER TABLE fixed_slot_misses FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON fixed_slot_misses TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
