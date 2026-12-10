-- 0113 · Instruções de pagamento automáticas: o que falta entregar à cliente e quantas vezes já tentamos.
-- Só colunas novas, nullable ou com default; nada existente muda. O RLS da tabela já cobre as colunas.
--   nopay  = reserva saiu sem como pagar (sem Pix nem Mercado Pago): manda sozinho quando houver
--   code   = o Pix copia e cola (2ª mensagem) não saiu
--   resend = a mensagem com o como pagar não chegou (falha ou presa): reenviar
--   failed = desistimos e avisamos a responsável (push); não tenta mais

ALTER TABLE appointments
  ADD COLUMN pay_instructions_state text
    CHECK (pay_instructions_state IN ('nopay', 'code', 'resend', 'failed')),
  ADD COLUMN pay_instructions_retry_at timestamptz,
  ADD COLUMN pay_instructions_tries smallint NOT NULL DEFAULT 0,
  ADD COLUMN pay_instructions_notified_at timestamptz;

CREATE INDEX appointments_pay_instructions_open ON appointments (pay_instructions_state)
  WHERE pay_instructions_state IN ('nopay', 'code', 'resend');
