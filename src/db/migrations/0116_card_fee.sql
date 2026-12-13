-- 0116 · Taxa do cartão (onda 1, Task 9): quanto a maquininha cobra, para mostrar o valor líquido no Financeiro.
--   tenants.card_fee_bps       taxa em pontos-base (399 = 3,99%), de 0 a 2000; 0 = sem taxa.
--   client_ledger.fee_cents    taxa gravada no momento do pagamento em cartão (trocar a taxa depois não mexe nos antigos);
--                              a anulação copia o valor negativo. O extrato continua só com INSERT.
-- Só colunas novas com default; nada apagado.
ALTER TABLE tenants
  ADD COLUMN card_fee_bps integer NOT NULL DEFAULT 0 CHECK (card_fee_bps BETWEEN 0 AND 2000);
GRANT UPDATE (card_fee_bps) ON tenants TO app_user;

ALTER TABLE client_ledger
  ADD COLUMN fee_cents integer NOT NULL DEFAULT 0;
