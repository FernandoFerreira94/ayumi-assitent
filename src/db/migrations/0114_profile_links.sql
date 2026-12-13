-- 0114 · Link "complete seu cadastro" na 1ª mensagem (onda 1, Task 6).
-- Numeração: o plano previa 0103; a pasta já passou de 0112. Só colunas/tabelas novas; nada existente muda.
--   tenants.profile_link_on     chave "Pedir o aniversário no 1º agendamento" (Ajustes > Mensagens > Aniversário); padrão desligada.
--   client_profile_links        link de uso público (/c/<token>); guarda só o SHA-256 do token. Vale 60 dias; usado_at marca o
--                               primeiro uso (o link continua abrindo para corrigir até vencer).
--   profile_link_attempts       freio por IP: 1 linha por (hash do IP, hora). Sem tenant_id de propósito: a página é pública e o
--                               freio vale antes de saber de quem é o link. Guarda só o hash do IP.
ALTER TABLE tenants ADD COLUMN profile_link_on boolean NOT NULL DEFAULT false;
GRANT UPDATE (profile_link_on) ON tenants TO app_user;

CREATE TABLE client_profile_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Cliente do mesmo estabelecimento: link de uma cliente de outro salão nem entra
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX client_profile_links_client ON client_profile_links (tenant_id, client_id);

GRANT SELECT, INSERT, UPDATE (used_at) ON client_profile_links TO app_user;
ALTER TABLE client_profile_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_profile_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON client_profile_links TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE TABLE profile_link_attempts (
  ip_hash text NOT NULL CHECK (length(ip_hash) <= 64),
  hour_start timestamptz NOT NULL,
  tries integer NOT NULL DEFAULT 1,
  PRIMARY KEY (ip_hash, hour_start)
);
CREATE INDEX profile_link_attempts_hour ON profile_link_attempts (hour_start);
