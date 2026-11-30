-- 0070 · Cliente sem telefone (30/11): quem marca pelo Instagram pode não ter WhatsApp.
-- phone_e164 passa a aceitar null (o único por estúdio continua valendo: no Postgres, nulls não colidem).
-- instagram guarda o @ sem a arroba, opcional. Nenhum dado existente muda.
ALTER TABLE clients ALTER COLUMN phone_e164 DROP NOT NULL;
ALTER TABLE clients ADD COLUMN instagram text;
