-- 0127 · Vínculo da cliente com o contato do Google (checagem de nome e telefone editados no celular).
-- Rollback: DROP INDEX IF EXISTS clients_google_contact; ALTER TABLE clients DROP COLUMN IF EXISTS google_contact_id,
--   DROP COLUMN IF EXISTS google_name, DROP COLUMN IF EXISTS google_phone;
-- Idempotente e só aditiva: colunas nulas, nenhuma linha muda. Clientes antigas ligam pelo telefone na primeira checagem.
--
-- google_contact_id: resourceName da People API (ex.: people/c123). google_name/google_phone: último valor visto no
-- Google; se o Bubbly ainda tem esse valor, a mudança do Google entra sozinha (src/features/contacts/google-sync-rules.ts).

ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_contact_id text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_name text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS google_phone text;
-- Um contato do Google liga a uma cliente só por estúdio
CREATE UNIQUE INDEX IF NOT EXISTS clients_google_contact ON clients (tenant_id, google_contact_id)
  WHERE google_contact_id IS NOT NULL;
