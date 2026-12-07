-- 0091 · Link de cobrança do restante (04/12): a cobrança online passa a ter um tipo. 'deposit' = o sinal (como
-- sempre foi); 'balance' = o que falta do atendimento depois do sinal, enviado pelo botão "Enviar link do restante".
-- Só coluna nova com padrão: nenhuma cobrança existente muda.
ALTER TABLE payments_online
  ADD COLUMN kind text NOT NULL DEFAULT 'deposit' CHECK (kind IN ('deposit', 'balance'));
