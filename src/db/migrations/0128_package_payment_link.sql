-- 0128 · Venda de pacote por link de pagamento agendado.
-- client_packages: awaiting_cents (não nulo = venda por link ainda não paga), link_at (quando enviar o link),
--   link_sent_at (quando foi enviado), cancelled_at (venda cancelada antes do pagamento).
-- payments_online: a cobrança passa a poder pertencer a um pacote em vez de um horário. Exatamente um dos dois
--   (appointment_id, client_package_id) é preenchido; kind ganha o valor 'package'.
-- Rollback (só depois de reverter o código e apagar as cobranças de pacote):
--   DROP INDEX IF EXISTS client_packages_link_due_idx; DROP INDEX IF EXISTS payments_online_package;
--   ALTER TABLE payments_online DROP CONSTRAINT payments_online_target_chk, DROP COLUMN client_package_id,
--     ALTER COLUMN appointment_id SET NOT NULL;
--   ALTER TABLE payments_online DROP CONSTRAINT payments_online_kind_check;
--   ALTER TABLE payments_online ADD CONSTRAINT payments_online_kind_check CHECK (kind IN ('deposit', 'balance'));
--   ALTER TABLE client_packages DROP COLUMN awaiting_cents, DROP COLUMN link_at, DROP COLUMN link_sent_at,
--     DROP COLUMN cancelled_at;
-- Só aditiva: colunas novas nulas, nenhuma linha existente muda.

ALTER TABLE client_packages
  ADD COLUMN awaiting_cents integer,
  ADD COLUMN link_at timestamptz,
  ADD COLUMN link_sent_at timestamptz,
  ADD COLUMN cancelled_at timestamptz;

ALTER TABLE payments_online
  ALTER COLUMN appointment_id DROP NOT NULL,
  ADD COLUMN client_package_id uuid REFERENCES client_packages(id);

ALTER TABLE payments_online
  ADD CONSTRAINT payments_online_target_chk CHECK ((appointment_id IS NULL) <> (client_package_id IS NULL));

-- O check de kind (0091) nasceu sem nome explícito
ALTER TABLE payments_online DROP CONSTRAINT payments_online_kind_check;
ALTER TABLE payments_online
  ADD CONSTRAINT payments_online_kind_check CHECK (kind IN ('deposit', 'balance', 'package'));

CREATE INDEX payments_online_package ON payments_online (client_package_id) WHERE client_package_id IS NOT NULL;
CREATE INDEX client_packages_link_due_idx ON client_packages (link_at)
  WHERE link_at IS NOT NULL AND cancelled_at IS NULL;
