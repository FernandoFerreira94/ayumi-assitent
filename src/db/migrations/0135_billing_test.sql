-- 0135 · Plano de teste por conta (10/12): a conta marcada vê as telas de cobrança mesmo com BILLING_ENABLED
-- desligado, sem Mercado Pago. Só o admin do produto marca. Nunca entra na limpeza do pós-cancelamento.
-- Rollback (só depois de reverter o código): ALTER TABLE tenants DROP COLUMN billing_test;

ALTER TABLE tenants ADD COLUMN billing_test boolean NOT NULL DEFAULT false;
