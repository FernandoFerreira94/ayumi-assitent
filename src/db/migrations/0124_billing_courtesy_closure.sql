-- 0124 · Cortesia por período e pós-cancelamento (07/12): só objetos novos.
-- billing_courtesy_grants: cortesia (14/30/60/90 dias) sem pagar; origem 'cancel_offer' (oferta ao cancelar) ou 'admin'.
--   Uma única cortesia 'cancel_offer' por assinatura (índice único parcial). Escrita só pelo dono do banco; app_user lê a própria linha.
-- billing_subscriptions: motivo do cancelamento e opt-in de novidades.
-- tenants: datas do "só consulta" (read_only_since), da limpeza (purge_at), do aviso de 7 dias (purge_warned_at) e do encerramento (closed_at).
-- Rollback (só depois de reverter o código):
--   DROP TABLE billing_courtesy_grants;
--   ALTER TABLE billing_subscriptions DROP COLUMN cancel_reason, DROP COLUMN marketing_opt_in;
--   DROP INDEX tenants_purge_at;
--   ALTER TABLE tenants DROP COLUMN read_only_since, DROP COLUMN purge_at, DROP COLUMN purge_warned_at, DROP COLUMN closed_at;

CREATE TABLE billing_courtesy_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES billing_subscriptions(id) ON DELETE CASCADE,
  days integer NOT NULL CHECK (days > 0),
  source text NOT NULL CHECK (source IN ('cancel_offer', 'admin')),
  reason text CHECK (reason IS NULL OR length(reason) <= 300),
  granted_by text REFERENCES "user"(id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX billing_courtesy_grants_one_offer ON billing_courtesy_grants (subscription_id) WHERE source = 'cancel_offer';
CREATE INDEX billing_courtesy_grants_tenant ON billing_courtesy_grants (tenant_id, ends_at);

GRANT SELECT ON billing_courtesy_grants TO app_user;
ALTER TABLE billing_courtesy_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON billing_courtesy_grants FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE billing_subscriptions
  ADD COLUMN cancel_reason text CHECK (cancel_reason IS NULL OR length(cancel_reason) <= 60),
  ADD COLUMN marketing_opt_in boolean NOT NULL DEFAULT false;

ALTER TABLE tenants
  ADD COLUMN read_only_since timestamptz,
  ADD COLUMN purge_at timestamptz,
  ADD COLUMN purge_warned_at timestamptz,
  ADD COLUMN closed_at timestamptz;
CREATE INDEX tenants_purge_at ON tenants (purge_at) WHERE purge_at IS NOT NULL;
