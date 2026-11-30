-- 0068 · Extra do agendamento (prancha D1, 29/11): valor a mais em R$ com descrição opcional, um por atendimento.
-- price_cents continua sendo o total final (serviço − desconto + extra); extra_cents/extra_label só detalham.
-- Número 0068: 0066 está reservada (tenants.cancel_notice) e 0067 está proposta (message_templates).
-- Só colunas novas com default: o código antigo ignora. GRANT e RLS de appointments já valem para a tabela
-- inteira (0001: GRANT SELECT, INSERT, UPDATE, DELETE ON appointments; policy por tenant), sem grant por coluna.
-- Rollback (só depois de reverter o código): ALTER TABLE appointments DROP COLUMN extra_label, DROP COLUMN extra_cents;
ALTER TABLE appointments
  ADD COLUMN extra_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN extra_label text;
ALTER TABLE appointments ADD CONSTRAINT appointments_extra_cents_range
  CHECK (extra_cents >= 0 AND extra_cents < 10000000);
ALTER TABLE appointments ADD CONSTRAINT appointments_extra_label_len
  CHECK (extra_label IS NULL OR char_length(extra_label) <= 60);
