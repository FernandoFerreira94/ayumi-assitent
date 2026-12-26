-- 0172 · in_app: a pessoa tem como abrir o chamado no sistema; o WhatsApp só avisa.
-- Só aditiva (coluna nova, CHECK mais largo).
-- Rollback (depois de reverter o código): apagar as mensagens 'nudge', voltar o CHECK da 0164 e DROP COLUMN in_app.

-- `support_tickets` tem RLS forçada: sem superusuário nem BYPASSRLS o UPDATE abaixo poderia alcançar 0 linhas e
-- terminar calado. Melhor falhar alto, antes de tudo (como na 0159).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'migration 0172 precisa rodar como superusuário ou BYPASSRLS (current_user = %)', current_user;
  END IF;
END $$;

ALTER TABLE support_tickets ADD COLUMN in_app boolean NOT NULL DEFAULT false;
UPDATE support_tickets SET in_app = true WHERE source = 'app' OR (tenant_id IS NOT NULL AND opened_by IS NOT NULL);
GRANT INSERT (in_app) ON support_tickets TO app_user;

ALTER TABLE support_ticket_messages DROP CONSTRAINT support_ticket_messages_wa_kind_check;
ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_wa_kind_check
  CHECK (wa_kind IN ('received', 'reply', 'ask', 'resolve', 'auto_close', 'check', 'nudge'));
