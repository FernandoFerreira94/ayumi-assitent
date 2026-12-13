-- 0121 · Ficha técnica da cliente: versões do mapa de cílios e da fórmula de cor.
-- Rollback (só se nada usar ainda): DROP TABLE IF EXISTS client_fichas;
-- Idempotente: pode rodar de novo sem erro e sem apagar dados.
--
-- Só inserção: cada "Salvar" cria uma versão; a ficha mostra a última. O app não edita nem apaga versão
-- (app_user só tem SELECT e INSERT). Cliente excluída leva as fichas pelo cascade.
-- data: formato por tipo validado com zod no código (src/features/fichas/rules.ts).

CREATE TABLE IF NOT EXISTS client_fichas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('lash', 'color')),
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  -- Agendamento de onde a ficha foi salva; apagar o agendamento só solta o vínculo
  appointment_id uuid,
  -- Quem salvou; null = usuário apagado
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE SET NULL (appointment_id)
);
-- Última versão por cliente e tipo
CREATE INDEX IF NOT EXISTS client_fichas_latest ON client_fichas (tenant_id, client_id, kind, created_at DESC);
CREATE INDEX IF NOT EXISTS client_fichas_appointment ON client_fichas (tenant_id, appointment_id) WHERE appointment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS client_fichas_created_by ON client_fichas (created_by) WHERE created_by IS NOT NULL;

GRANT SELECT, INSERT ON client_fichas TO app_user;
ALTER TABLE client_fichas ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_fichas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON client_fichas;
CREATE POLICY tenant_isolation ON client_fichas TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
