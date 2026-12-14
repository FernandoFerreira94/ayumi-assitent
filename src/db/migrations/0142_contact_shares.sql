-- 0142 · Clientes por profissional (Empresa): compartilhamento dos contatos da profissional e origem do cliente.
-- Só acrescenta tabela e coluna. Para voltar atrás, reverter o código primeiro e remover as duas à mão.

CREATE TABLE contact_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES professionals (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('requested', 'shared', 'declined', 'stopped')),
  requested_at timestamptz,
  requested_by text,
  decided_at timestamptz,
  imported_count int NOT NULL DEFAULT 0,
  last_import_at timestamptz,
  UNIQUE (tenant_id, professional_id)
);
CREATE INDEX contact_shares_professional ON contact_shares (professional_id);

GRANT SELECT, INSERT, UPDATE ON contact_shares TO app_user;
ALTER TABLE contact_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_shares FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON contact_shares TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- De onde a profissional trouxe o contato (nulo = cadastrado pelo salão)
ALTER TABLE clients ADD COLUMN brought_from text CHECK (brought_from IN ('device', 'google', 'file'));
