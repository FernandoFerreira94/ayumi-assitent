-- Convite por código: link de 48 h + código de 6 dígitos enviado ao contato cadastrado (WhatsApp, e-mail ou os dois),
-- trava com 5 erros. Só o hash do código fica no banco. Transacional (o migrate roda cada arquivo numa transação).
-- Convites existentes não mudam (channel NULL = sem código, expires_at intocado).

ALTER TABLE team_invites
  ADD COLUMN phone_e164 text,
  ADD COLUMN channel text CHECK (channel IN ('whatsapp', 'email', 'both')),
  ADD COLUMN code_hash text,
  ADD COLUMN code_expires_at timestamptz,
  ADD COLUMN code_sent_at timestamptz,
  ADD COLUMN code_sends int NOT NULL DEFAULT 0,
  ADD COLUMN code_attempts int NOT NULL DEFAULT 0,
  -- Conta que acertou o código: só ela consegue aceitar o convite
  ADD COLUMN code_verified_by text,
  ADD COLUMN locked_at timestamptz;

-- Prévia da página pública /convite/<token>: ganha telefone e canal; state ganha 'locked'.
DROP FUNCTION IF EXISTS team_invite_preview(text);
CREATE FUNCTION team_invite_preview(p_hash text)
RETURNS TABLE (tenant_name text, role text, professional_name text, state text, email text, profession text, bond text,
               phone_e164 text, channel text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT t.name, i.role, p.display_name,
         CASE WHEN i.used_at IS NOT NULL THEN 'used'
              WHEN i.locked_at IS NOT NULL THEN 'locked'
              WHEN i.expires_at <= now() THEN 'expired'
              ELSE 'valid' END,
         i.email, p.profession, p.bond, i.phone_e164, i.channel
  FROM team_invites i
  JOIN tenants t ON t.id = i.tenant_id
  LEFT JOIN professionals p ON p.id = i.professional_id
  WHERE i.token_hash = p_hash
$$;
REVOKE ALL ON FUNCTION team_invite_preview(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION team_invite_preview(text) TO app_user;

-- Registra o envio de um código (o hash; o código em si nunca vem para o banco). Devolve para onde mandar.
-- Falha com INVITE_INVALID | INVITE_USED | INVITE_EXPIRED | INVITE_LOCKED | INVITE_CODE_WAIT | INVITE_CODE_LIMIT.
CREATE FUNCTION issue_invite_code(p_hash text, p_code_hash text)
RETURNS TABLE (tenant_id uuid, tenant_name text, phone_e164 text, email text, channel text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v team_invites%ROWTYPE;
BEGIN
  SELECT * INTO v FROM team_invites WHERE token_hash = p_hash FOR UPDATE;
  IF NOT FOUND OR v.channel IS NULL THEN RAISE EXCEPTION 'INVITE_INVALID'; END IF;
  IF v.used_at IS NOT NULL THEN RAISE EXCEPTION 'INVITE_USED'; END IF;
  IF v.locked_at IS NOT NULL THEN RAISE EXCEPTION 'INVITE_LOCKED'; END IF;
  IF v.expires_at <= now() THEN RAISE EXCEPTION 'INVITE_EXPIRED'; END IF;
  IF v.code_sends >= 5 THEN RAISE EXCEPTION 'INVITE_CODE_LIMIT'; END IF;
  IF v.code_sent_at IS NOT NULL AND v.code_sent_at > now() - interval '60 seconds' THEN
    RAISE EXCEPTION 'INVITE_CODE_WAIT';
  END IF;
  UPDATE team_invites SET code_hash = p_code_hash, code_expires_at = now() + interval '10 minutes',
         code_sent_at = now(), code_sends = code_sends + 1, code_verified_by = NULL
  WHERE id = v.id;
  RETURN QUERY
    SELECT v.tenant_id, t.name, v.phone_e164, v.email, v.channel FROM tenants t WHERE t.id = v.tenant_id;
END $$;
REVOKE ALL ON FUNCTION issue_invite_code(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION issue_invite_code(text, text) TO app_user;

-- Confere o código. SEM RAISE de propósito: um erro desfaria a transação e a contagem de tentativas voltaria a zero.
-- Devolve ok | wrong | locked | expired_code | no_code | invalid.
CREATE FUNCTION check_invite_code(p_hash text, p_code_hash text, p_user text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v team_invites%ROWTYPE;
BEGIN
  SELECT * INTO v FROM team_invites WHERE token_hash = p_hash FOR UPDATE;
  IF NOT FOUND OR v.channel IS NULL OR v.used_at IS NOT NULL OR v.expires_at <= now() THEN RETURN 'invalid'; END IF;
  IF v.locked_at IS NOT NULL THEN RETURN 'locked'; END IF;
  IF v.code_hash IS NULL THEN RETURN 'no_code'; END IF;
  IF v.code_expires_at <= now() THEN RETURN 'expired_code'; END IF;
  IF v.code_hash = p_code_hash THEN
    UPDATE team_invites SET code_verified_by = p_user WHERE id = v.id;
    RETURN 'ok';
  END IF;
  IF v.code_attempts + 1 >= 5 THEN
    UPDATE team_invites SET code_attempts = code_attempts + 1, locked_at = now() WHERE id = v.id;
    RETURN 'locked';
  END IF;
  UPDATE team_invites SET code_attempts = code_attempts + 1 WHERE id = v.id;
  RETURN 'wrong';
END $$;
REVOKE ALL ON FUNCTION check_invite_code(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION check_invite_code(text, text, text) TO app_user;

-- Envio que não saiu por canal nenhum não conta como envio.
CREATE FUNCTION undo_invite_code(p_hash text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE team_invites SET code_hash = NULL, code_sent_at = NULL, code_sends = greatest(code_sends - 1, 0)
  WHERE token_hash = p_hash
$$;
REVOKE ALL ON FUNCTION undo_invite_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION undo_invite_code(text) TO app_user;

-- Aceitar exige o código conferido pela mesma conta (convite com canal) e convite não travado.
CREATE OR REPLACE FUNCTION accept_team_invite(p_hash text, p_user text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v team_invites%ROWTYPE;
BEGIN
  UPDATE team_invites SET used_at = now()
  WHERE token_hash = p_hash AND used_at IS NULL AND expires_at > now() AND locked_at IS NULL
  RETURNING * INTO v;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM team_invites WHERE token_hash = p_hash AND used_at IS NOT NULL) THEN
      RAISE EXCEPTION 'INVITE_USED';
    ELSIF EXISTS (SELECT 1 FROM team_invites WHERE token_hash = p_hash AND locked_at IS NOT NULL) THEN
      RAISE EXCEPTION 'INVITE_LOCKED';
    ELSIF EXISTS (SELECT 1 FROM team_invites WHERE token_hash = p_hash) THEN
      RAISE EXCEPTION 'INVITE_EXPIRED';
    END IF;
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;
  IF v.channel IS NOT NULL AND v.code_verified_by IS DISTINCT FROM p_user THEN
    RAISE EXCEPTION 'INVITE_CODE_REQUIRED';
  END IF;
  IF EXISTS (SELECT 1 FROM memberships WHERE user_id = p_user) THEN
    RAISE EXCEPTION 'INVITE_HAS_SALON';
  END IF;
  IF v.email IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM "user" u WHERE u.id = p_user AND lower(u.email) = lower(v.email)) THEN
    RAISE EXCEPTION 'INVITE_EMAIL';
  END IF;
  IF v.professional_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM memberships WHERE professional_id = v.professional_id) THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;
  INSERT INTO memberships (user_id, tenant_id, role, professional_id, onboarding_done_at)
  VALUES (p_user, v.tenant_id, v.role, v.professional_id, now());
  RETURN v.tenant_id;
END $$;
