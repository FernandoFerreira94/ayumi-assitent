-- 0092 · Link de cobrança agendado (04/12): a dona escolhe, ao agendar, um dia e uma hora para o link de pagamento
-- sair sozinho para a cliente. deposit_link_at = quando enviar; deposit_link_sent_at = quando saiu (null = ainda não).
-- Só colunas novas, nulas, mais um índice parcial para o job achar o que venceu: nenhuma linha existente muda.
ALTER TABLE appointments
  ADD COLUMN deposit_link_at timestamptz,
  ADD COLUMN deposit_link_sent_at timestamptz;

CREATE INDEX appointments_deposit_link_due ON appointments (deposit_link_at) WHERE deposit_link_at IS NOT NULL;
