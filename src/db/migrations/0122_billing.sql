-- 0122 · Cobrança do assinante: assinaturas, pagamentos e avisos do Mercado Pago (07/12).
-- billing_subscriptions: uma linha por tentativa/ciclo de assinatura; troca de plano cria nova linha com replaces_id.
-- billing_payments: um pagamento do Mercado Pago por linha (mp_payment_id único); o valor nunca muda depois de gravado.
-- billing_events: ids dos avisos já tratados (idempotência). Sem policy e sem GRANT: só o dono do banco usa.
-- Escrita é só do dono do banco (webhook, worker, actions via getDb()); app_user apenas lê a própria linha.
-- payment_method: 'card' (renovação automática) ou 'pix' (cobrança avulsa por período, sem renovação automática).
-- Rollback (só depois de reverter o código):
--   DROP TABLE billing_payments; DROP TABLE billing_events; DROP TABLE billing_subscriptions;
--   DROP FUNCTION IF EXISTS billing_payments_amount_immutable();

CREATE TABLE billing_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id text NOT NULL CHECK (plan_id IN ('individual', 'empresa_2_3', 'empresa_4_6', 'empresa_7_10')),
  interval text NOT NULL CHECK (interval IN ('month', 'year')),
  payment_method text NOT NULL DEFAULT 'card' CHECK (payment_method IN ('card', 'pix')),
  status text NOT NULL CHECK (status IN ('pending', 'active', 'past_due', 'canceled', 'expired')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  mp_preapproval_id text UNIQUE CHECK (mp_preapproval_id IS NULL OR length(mp_preapproval_id) <= 64),
  replaces_id uuid REFERENCES billing_subscriptions(id),
  current_period_end timestamptz,
  next_payment_at timestamptz,
  canceled_at timestamptz,
  -- Cancelada, mas vale até o fim do período já pago
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  -- Inclui a Agenda automática no valor (o valor esperado vem sempre do plans.json)
  auto_agenda boolean NOT NULL DEFAULT false,
  -- Descida de faixa ou Agenda desligada, aplicada na próxima cobrança: { planId, interval, autoAgenda, amountCents, requestedAt }
  pending_change jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- No máximo uma pendente e uma vigente (active/past_due) por estabelecimento; active + pending convivem na troca de plano
CREATE UNIQUE INDEX billing_subscriptions_one_pending ON billing_subscriptions (tenant_id) WHERE status = 'pending';
CREATE UNIQUE INDEX billing_subscriptions_one_live ON billing_subscriptions (tenant_id) WHERE status IN ('active', 'past_due');
CREATE INDEX billing_subscriptions_replaces ON billing_subscriptions (replaces_id) WHERE replaces_id IS NOT NULL;

CREATE TABLE billing_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES billing_subscriptions(id) ON DELETE CASCADE,
  mp_payment_id text NOT NULL UNIQUE CHECK (length(mp_payment_id) <= 64),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  payment_method text NOT NULL DEFAULT 'card' CHECK (payment_method IN ('card', 'pix')),
  status text NOT NULL CHECK (status IN ('approved', 'pending', 'rejected', 'refunded', 'charged_back', 'cancelled')),
  status_detail text CHECK (status_detail IS NULL OR length(status_detail) <= 120),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_payments_subscription ON billing_payments (subscription_id, created_at);
CREATE INDEX billing_payments_tenant ON billing_payments (tenant_id, created_at);

-- O valor do pagamento é o que foi cobrado: o status avança, o valor não muda
CREATE FUNCTION billing_payments_amount_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.amount_cents IS DISTINCT FROM OLD.amount_cents THEN
    RAISE EXCEPTION 'billing_payments.amount_cents não pode ser alterado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER billing_payments_amount_immutable BEFORE UPDATE ON billing_payments
  FOR EACH ROW EXECUTE FUNCTION billing_payments_amount_immutable();

CREATE TABLE billing_events (
  id text PRIMARY KEY CHECK (length(id) <= 200),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

-- RLS ligada sem FORCE: o dono do banco ignora; app_user só lê a própria linha
GRANT SELECT ON billing_subscriptions, billing_payments TO app_user;
ALTER TABLE billing_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON billing_subscriptions FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY tenant_isolation ON billing_payments FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
