-- 0150 · Conta do Mercado Pago que recebe as assinaturas do Bubbly, conectada em /admin/recebimento. Linha única.
-- Sem GRANT para app_user: só o servidor lê e escreve. Sem linha = vale a variável MP_BILLING_ACCESS_TOKEN.
-- Tokens cifrados com a mesma rotina dos salões (features/google/token-crypto).
-- Rollback: remover a tabela billing_receiver (nada mais depende dela).
CREATE TABLE billing_receiver (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  mp_user_id text NOT NULL,
  display_name text,
  account_hint text NOT NULL,
  access_token text NOT NULL,
  refresh_token text,
  expires_at timestamptz NOT NULL,
  live_mode boolean NOT NULL,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  last_error_at timestamptz
);
ALTER TABLE billing_receiver ENABLE ROW LEVEL SECURITY;
