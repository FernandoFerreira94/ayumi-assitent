-- 0089 · Sinal pendente no lugar do lembrete (03/12): horário com sinal pedido e não pago recebe, no 1º e no 2º
-- aviso, o aviso "falta o sinal" com o link/Pix, em vez do "Passando para lembrar". Editável na Central.
-- Só colunas novas; nenhum texto salvo muda.
ALTER TABLE tenants ADD COLUMN deposit_due_notice boolean NOT NULL DEFAULT true;
ALTER TABLE tenants ADD COLUMN deposit_due_template text;
