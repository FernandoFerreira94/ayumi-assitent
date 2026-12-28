-- 0180 · Aviso de mudança de plano: guarda o plano de antes da troca até a responsável ver o aviso ao entrar.
-- null = nada a avisar. Só acrescenta, não mexe em dado.
-- Rollback: ALTER TABLE tenants DROP COLUMN plan_before;
ALTER TABLE tenants ADD COLUMN plan_before text;
GRANT UPDATE (plan_before) ON tenants TO app_user;
