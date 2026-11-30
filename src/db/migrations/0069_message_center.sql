-- 0069 · Central de mensagens (30/11): liga/desliga da mensagem ao agendar, do aviso de cancelamento e das
-- respostas a 1/2/3, e os três textos das respostas editáveis. Só colunas novas: nenhum texto salvo muda.
ALTER TABLE tenants ADD COLUMN booking_notice boolean NOT NULL DEFAULT true;
ALTER TABLE tenants ADD COLUMN cancel_notice boolean NOT NULL DEFAULT true;
ALTER TABLE tenants ADD COLUMN reply_notice boolean NOT NULL DEFAULT true;
ALTER TABLE tenants ADD COLUMN reply_confirm_template text;
ALTER TABLE tenants ADD COLUMN reply_reschedule_template text;
ALTER TABLE tenants ADD COLUMN reply_cancel_template text;
GRANT UPDATE (booking_notice, cancel_notice, reply_notice, reply_confirm_template, reply_reschedule_template,
  reply_cancel_template) ON tenants TO app_user;
