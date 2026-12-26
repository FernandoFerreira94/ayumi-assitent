-- 0169 · Nota do atendimento dada pelo cliente no link (1 a 5 estrelas) e curtida nos avisos do dono.
--   Rollback: DROP TABLE platform_notice_likes; DROP TABLE appointment_ratings;
--   Duas tabelas novas; nenhuma linha existente muda.

--   appointment_ratings  uma nota por agendamento; some com ele. Sem texto e sem dado pessoal.
CREATE TABLE appointment_ratings (
  appointment_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, appointment_id) REFERENCES appointments (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX appointment_ratings_tenant ON appointment_ratings (tenant_id, appointment_id);

GRANT SELECT, INSERT, UPDATE (stars, updated_at) ON appointment_ratings TO app_user;
ALTER TABLE appointment_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_ratings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON appointment_ratings TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

--   platform_notice_likes  quem curtiu o aviso (por pessoa); desfazer apaga a linha.
CREATE TABLE platform_notice_likes (
  notice_id uuid NOT NULL REFERENCES platform_notices(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  liked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notice_id, user_id)
);
GRANT SELECT, INSERT, DELETE ON platform_notice_likes TO app_user;
ALTER TABLE platform_notice_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_notice_likes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON platform_notice_likes TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
