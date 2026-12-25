-- 0166 · Agendamento online: sinal geral ("Cobrar ao agendar") para todos os serviços do link.
-- Rollback: ALTER TABLE tenants DROP COLUMN IF EXISTS public_deposit;
-- Coluna nova com default: nenhuma linha muda de comportamento.
ALTER TABLE tenants ADD COLUMN public_deposit boolean NOT NULL DEFAULT false;
GRANT UPDATE (public_deposit) ON tenants TO app_user;
