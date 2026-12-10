-- 0132 · Restante do pacote (venda com sinal + restante).
-- client_packages: balance_cents (restante a receber depois do sinal), balance_link_at (quando enviar o link do
--   restante), balance_link_sent_at (quando foi enviado).
-- payments_online: kind ganha o valor 'package_balance' (cobrança do restante do pacote).
-- Rollback (só depois de reverter o código e apagar as cobranças package_balance):
--   DROP INDEX IF EXISTS client_packages_balance_due_idx;
--   ALTER TABLE payments_online DROP CONSTRAINT payments_online_kind_check;
--   ALTER TABLE payments_online ADD CONSTRAINT payments_online_kind_check CHECK (kind IN ('deposit', 'balance', 'package'));
--   ALTER TABLE client_packages DROP COLUMN balance_cents, DROP COLUMN balance_link_at, DROP COLUMN balance_link_sent_at;
--   REVOKE UPDATE (balance_cents, balance_link_at, balance_link_sent_at) ON client_packages FROM app_user;
-- Só aditiva: colunas novas nulas, nenhuma linha existente muda.

ALTER TABLE client_packages
  ADD COLUMN balance_cents integer,
  ADD COLUMN balance_link_at timestamptz,
  ADD COLUMN balance_link_sent_at timestamptz;

ALTER TABLE payments_online DROP CONSTRAINT payments_online_kind_check;
ALTER TABLE payments_online
  ADD CONSTRAINT payments_online_kind_check CHECK (kind IN ('deposit', 'balance', 'package', 'package_balance'));

CREATE INDEX client_packages_balance_due_idx ON client_packages (balance_link_at)
  WHERE balance_link_at IS NOT NULL AND cancelled_at IS NULL;

-- O app (RLS) só atualiza colunas liberadas (ver 0129): o restante precisa ser zerado/reagendado pelo app
GRANT UPDATE (balance_cents, balance_link_at, balance_link_sent_at) ON client_packages TO app_user;
