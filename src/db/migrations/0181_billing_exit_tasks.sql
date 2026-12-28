-- 0181 · Fila do que falta fazer no Mercado Pago depois que a conta foi excluída: cancelar a assinatura e devolver
-- pagamento. Gravada na mesma transação da exclusão, para o id não se perder se o Mercado Pago falhar.
-- Só ids do Mercado Pago e datas, sem tenant_id (o estabelecimento já não existe) nem dado pessoal.
-- refund_since: devolve toda cobrança aprovada desta data em diante (só tarefa de assinatura).
-- Sem policy nem grant: só o dono do banco (web e worker) lê e escreve.
-- Só aditiva. Rollback (só depois de reverter o código): DROP TABLE billing_exit_tasks;

CREATE TABLE billing_exit_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mp_preapproval_id text UNIQUE CHECK (length(mp_preapproval_id) <= 64),
  refund_since timestamptz,
  mp_payment_id text UNIQUE CHECK (length(mp_payment_id) <= 64),
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz,
  CHECK (num_nonnulls(mp_preapproval_id, mp_payment_id) = 1),
  CHECK ((mp_preapproval_id IS NULL) = (refund_since IS NULL))
);
CREATE INDEX billing_exit_tasks_open ON billing_exit_tasks (attempts, created_at) WHERE done_at IS NULL;

ALTER TABLE billing_exit_tasks ENABLE ROW LEVEL SECURITY;
