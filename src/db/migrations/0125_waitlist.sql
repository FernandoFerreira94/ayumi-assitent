-- 0125 · Lista de espera (onda 2, Task 3).
-- Numeração: o plano previa 0118; a main já tem 0121 e outro PR usa 0122-0124. Só tabela nova; nada existente muda.
--   waitlist_entries   a dona coloca a cliente na lista quando nenhum horário serve. Vale 30 dias (expires_at).
--                      weekdays: 0-6 (0 = domingo), vazio = qualquer dia. shifts: manha | tarde | noite, vazio = qualquer.
--                      service_ids é gravado ORDENADO pela aplicação: o UNIQUE parcial abaixo compara o conjunto de serviços.
CREATE TABLE waitlist_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  service_ids uuid[] NOT NULL,
  weekdays smallint[] NOT NULL DEFAULT '{}',
  shifts text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'booked', 'removed', 'expired')),
  source text NOT NULL DEFAULT 'owner' CHECK (source IN ('owner', 'public')),
  expires_at timestamptz NOT NULL,
  appointment_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(service_ids) >= 1),
  CHECK (shifts <@ ARRAY['manha', 'tarde', 'noite']::text[]),
  CHECK (weekdays <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  -- Cliente do mesmo estabelecimento
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX waitlist_entries_status ON waitlist_entries (tenant_id, status, expires_at);
CREATE INDEX waitlist_entries_client ON waitlist_entries (tenant_id, client_id);
-- Uma entrada em espera por (cliente, conjunto de serviços)
CREATE UNIQUE INDEX waitlist_entries_one_waiting ON waitlist_entries (tenant_id, client_id, service_ids) WHERE status = 'waiting';

GRANT SELECT, INSERT, UPDATE ON waitlist_entries TO app_user;
ALTER TABLE waitlist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE waitlist_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON waitlist_entries TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
