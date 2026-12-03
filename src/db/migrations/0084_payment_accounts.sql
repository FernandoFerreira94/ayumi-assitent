-- 0084 · Conta Mercado Pago do estabelecimento para receber o sinal (03/12). Cada estabelecimento conecta a PRÓPRIA
-- conta pelo OAuth do app Bubbly; o dinheiro cai direto nela. Tokens cifrados (google/token-crypto).
-- `professional_id` fica reservado para o plano Empresa (§6.3: dinheiro na conta da profissional); nulo = estabelecimento.
-- Números: 0079–0083 são do plano Empresa (claude/empresa); 0087+ do comprovante lido pela IA.
-- Só objetos novos e colunas com padrão que mantém o comportamento de hoje (deposit_mode = 'pix_key').
-- Rollback (só depois de reverter o código):
--   DROP TABLE payment_accounts; ALTER TABLE tenants DROP COLUMN deposit_mode, DROP COLUMN accept_card;
ALTER TABLE tenants
  ADD COLUMN deposit_mode text NOT NULL DEFAULT 'pix_key' CHECK (deposit_mode IN ('pix_key', 'mercadopago')),
  ADD COLUMN accept_card boolean NOT NULL DEFAULT true;
GRANT UPDATE (deposit_mode, accept_card) ON tenants TO app_user;

CREATE TABLE payment_accounts (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  professional_id uuid,
  provider text NOT NULL DEFAULT 'mercadopago' CHECK (provider = 'mercadopago'),
  mp_user_id text NOT NULL UNIQUE,
  access_token text NOT NULL,
  refresh_token text,
  public_key text,
  live_mode boolean NOT NULL,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON payment_accounts TO app_user;
ALTER TABLE payment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON payment_accounts TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
