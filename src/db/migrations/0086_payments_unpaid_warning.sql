-- 0086 · Aviso único de sinal não pago (03/12): o link do Mercado Pago venceu sem pagamento e o worker mandou à
-- cliente um link novo avisando que o horário pode ser liberado (e avisou o responsável). warned_at marca a
-- cobrança vencida que gerou o aviso: o horário recebe esse aviso uma vez só.
-- Só coluna nova, nula: o código antigo ignora. GRANT e RLS de payments_online já valem para a tabela inteira.
-- Rollback (só depois de reverter o código): ALTER TABLE payments_online DROP COLUMN warned_at;
ALTER TABLE payments_online ADD COLUMN warned_at timestamptz;
