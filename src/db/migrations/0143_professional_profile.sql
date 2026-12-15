-- 0143 · Empresa: cadastro completo do profissional, entrega do convite e primeiro acesso.
-- Idempotente e não apaga nada. O backfill lê memberships: sem superusuário nem BYPASSRLS ele poderia afetar
-- 0 linhas calado e mandar profissional antigo para /boas-vindas. Melhor falhar alto, antes de tudo.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'migration 0143 precisa rodar como superusuário ou BYPASSRLS (current_user = %)', current_user;
  END IF;
END $$;

ALTER TABLE professionals
  ADD COLUMN IF NOT EXISTS full_name text CHECK (char_length(full_name) <= 120),
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS instagram text CHECK (char_length(instagram) <= 31),
  ADD COLUMN IF NOT EXISTS phone_e164 text,
  ADD COLUMN IF NOT EXISTS email text CHECK (char_length(email) <= 254),
  ADD COLUMN IF NOT EXISTS profession text CHECK (char_length(profession) <= 40),
  ADD COLUMN IF NOT EXISTS photo bytea CHECK (octet_length(photo) <= 200000),
  ADD COLUMN IF NOT EXISTS photo_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS payout_holder text CHECK (char_length(payout_holder) <= 120),
  ADD COLUMN IF NOT EXISTS pix_key_type text CHECK (pix_key_type IN ('phone', 'cpf', 'email', 'random')),
  ADD COLUMN IF NOT EXISTS setup_done_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS professionals_tenant_phone_active
  ON professionals (tenant_id, phone_e164)
  WHERE active AND phone_e164 IS NOT NULL;

ALTER TABLE team_invites
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS delivery text CHECK (delivery IN ('pending', 'sent', 'delivered', 'read', 'failed')),
  ADD COLUMN IF NOT EXISTS delivery_at timestamptz;

CREATE INDEX IF NOT EXISTS team_invites_external_id ON team_invites (external_id);

-- Quem já tem login antes desta migration não passa pelo primeiro acesso.
UPDATE professionals SET setup_done_at = now()
WHERE setup_done_at IS NULL
  AND id IN (SELECT professional_id FROM memberships WHERE professional_id IS NOT NULL);

-- A prévia do convite passa a devolver e-mail esperado, profissão e vínculo (mesmas garantias da 0075).
DROP FUNCTION IF EXISTS team_invite_preview(text);
CREATE FUNCTION team_invite_preview(p_hash text)
RETURNS TABLE (tenant_name text, role text, professional_name text, state text, email text, profession text, bond text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t.name, i.role, p.display_name,
         CASE WHEN i.used_at IS NOT NULL THEN 'used'
              WHEN i.expires_at <= now() THEN 'expired'
              ELSE 'valid' END,
         i.email, p.profession, p.bond
  FROM team_invites i
  JOIN tenants t ON t.id = i.tenant_id
  LEFT JOIN professionals p ON p.id = i.professional_id
  WHERE i.token_hash = p_hash
$$;
REVOKE ALL ON FUNCTION team_invite_preview(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION team_invite_preview(text) TO app_user;
