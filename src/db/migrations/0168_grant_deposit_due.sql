-- 0168 · A 0090 criou as colunas do aviso de sinal pendente sem GRANT UPDATE: ligar/desligar e editar a mensagem
-- em Ajustes > Mensagens falhava ("Algo deu errado"). Só permissão, não muda dado.
GRANT UPDATE (deposit_due_notice, deposit_due_template) ON tenants TO app_user;
