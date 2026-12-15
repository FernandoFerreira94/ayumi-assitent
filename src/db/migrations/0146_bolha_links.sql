-- 0146 · Vínculo do WhatsApp com a conta para o suporte da Bolha (bot do WhatsApp da própria Bubbly).
-- A pessoa gera no app (Ajustes > Ajuda e suporte) um código de 6 dígitos e manda no WhatsApp da Bubbly: o número
-- fica ligado ao estabelecimento por 90 dias e a Bolha passa a consultar, só para leitura, o estado dessa conta.
-- Só tabelas e colunas novas; nada existente muda.
--
-- Acesso: o app (app_user, com RLS por estabelecimento) cria códigos, vê e apaga os vínculos do próprio
-- estabelecimento. O webhook da Bolha roda como dono do banco: confere o código e acha o vínculo pelo telefone.

-- Código de uso único. Guardamos só o hash (HMAC com segredo do servidor), nunca o código.
CREATE TABLE bolha_link_codes (
  code_hash text PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bolha_link_codes_tenant ON bolha_link_codes (tenant_id, created_at DESC);
CREATE INDEX bolha_link_codes_expires ON bolha_link_codes (expires_at);

-- Um telefone fala por um estabelecimento por vez; um novo código troca o vínculo.
CREATE TABLE bolha_links (
  phone text PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX bolha_links_tenant ON bolha_links (tenant_id);
CREATE INDEX bolha_links_expires ON bolha_links (expires_at);

-- Tentativas erradas de código por telefone (trava de força bruta: 5 por hora)
ALTER TABLE bolha_contacts ADD COLUMN link_fails int NOT NULL DEFAULT 0;
ALTER TABLE bolha_contacts ADD COLUMN link_fails_since timestamptz;

GRANT SELECT, INSERT ON bolha_link_codes TO app_user;
ALTER TABLE bolha_link_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE bolha_link_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON bolha_link_codes TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

GRANT SELECT, DELETE ON bolha_links TO app_user;
ALTER TABLE bolha_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE bolha_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON bolha_links TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
