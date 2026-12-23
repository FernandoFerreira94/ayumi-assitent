-- 0159 · Link do cliente: marca o pedido de remarcar/cancelar feito pelo link público (sem mensagem no WhatsApp),
--   para ele entrar no alerta do salão. Zera quando o horário muda ou o salão o mantém.
--   Rollback: ALTER TABLE appointments DROP COLUMN link_request_at;
ALTER TABLE appointments ADD COLUMN link_request_at timestamptz;
