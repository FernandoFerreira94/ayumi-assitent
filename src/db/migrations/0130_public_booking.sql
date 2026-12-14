-- 0130 · Agendamento online pelo link público /s/<nome> (onda 2, PR 2.2).
-- Numeração: o plano previa 0120; a main já passou de 0127 e outras threads usam 0128 e 0129.
-- Rollback (Task 6): ALTER TABLE services DROP COLUMN IF EXISTS public_visible, DROP COLUMN IF EXISTS deposit_required;
--   ALTER TABLE tenants DROP COLUMN IF EXISTS public_needs_ok, DROP COLUMN IF EXISTS public_booking_on, DROP COLUMN IF EXISTS public_slug;
-- Só colunas novas, nulas ou com default; nenhuma linha existente muda. A Task 7 acrescenta as tabelas do código
-- de confirmação neste mesmo arquivo, na seção "Código pelo WhatsApp" abaixo.

-- ── Ajustes > Agendamento online (Task 6) ──────────────────────────────────────────────────────────────────
--   tenants.public_slug          endereço curto (/s/<nome>); único no app todo, 3 a 30 caracteres [a-z0-9-].
--   tenants.public_booking_on    chave "Receber agendamentos pelo link"; padrão desligada.
--   tenants.public_needs_ok      true = o agendamento do link espera o ok da dona; false = vale na hora.
--   services.public_visible      serviço aparece no link (padrão sim).
--   services.deposit_required    serviço que exige sinal: o link não agenda, manda chamar no WhatsApp (padrão não).
ALTER TABLE tenants ADD COLUMN public_slug text UNIQUE;
ALTER TABLE tenants ADD COLUMN public_booking_on boolean NOT NULL DEFAULT false;
ALTER TABLE tenants ADD COLUMN public_needs_ok boolean NOT NULL DEFAULT false;
ALTER TABLE tenants ADD CONSTRAINT tenants_public_slug_format CHECK (public_slug ~ '^[a-z0-9](-?[a-z0-9]){2,29}$');
GRANT UPDATE (public_slug, public_booking_on, public_needs_ok) ON tenants TO app_user;

ALTER TABLE services ADD COLUMN public_visible boolean NOT NULL DEFAULT true;
ALTER TABLE services ADD COLUMN deposit_required boolean NOT NULL DEFAULT false;
GRANT UPDATE (public_visible, deposit_required) ON services TO app_user;

-- ── Sino do link (Task 8) ──────────────────────────────────────────────────────────────────────────────────
--   appointments.booked_via      "public" = o próprio cliente marcou pelo link; nulo = a dona pelo app. O sino lista só os do link.
--   (app_user já tem INSERT/UPDATE na tabela inteira desde a 0001; coluna nova entra no GRANT de tabela.)
ALTER TABLE appointments ADD COLUMN booked_via text;
ALTER TABLE appointments ADD CONSTRAINT appointments_booked_via_check CHECK (booked_via IN ('public'));
--   appointments.awaiting_owner  "Espera meu ok": agendamento do link que a dona ainda não aprovou. Enquanto for true nada
--   automático sai para a cliente (confirmação, 1º aviso, sem resposta, "1"); Aprovar/Recusar no sino zera.
--   (mesmo GRANT de tabela da 0001: app_user já altera appointments inteira.)
ALTER TABLE appointments ADD COLUMN awaiting_owner boolean NOT NULL DEFAULT false;

-- ── Código pelo WhatsApp (Task 7) ──────────────────────────────────────────────────────────────────────────

--   public_booking_codes     código de 6 dígitos mandado pelo WhatsApp do estabelecimento; guarda só o SHA-256 (com tenant e
--                            telefone no sal). Vale 10 min, 5 tentativas. Ao acertar, grava o hash do "ticket" (15 min) que a
--                            Task 8 exige para criar o agendamento.
--   public_booking_attempts  freio por hora: 1 linha por (hash do telefone ou do IP, hora). Sem tenant_id de propósito (a página
--                            é pública e o freio vale antes de saber de quem é); guarda só hash, nunca IP nem telefone em claro.
CREATE TABLE public_booking_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  tries smallint NOT NULL DEFAULT 0,
  used_at timestamptz,
  ticket_hash text UNIQUE,
  ticket_expires_at timestamptz,
  ticket_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX public_booking_codes_phone ON public_booking_codes (tenant_id, phone_e164, created_at DESC);

GRANT SELECT, INSERT, UPDATE (tries, used_at, ticket_hash, ticket_expires_at, ticket_used_at), DELETE ON public_booking_codes TO app_user;
ALTER TABLE public_booking_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_booking_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public_booking_codes TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

CREATE TABLE public_booking_attempts (
  key_hash text NOT NULL CHECK (length(key_hash) <= 64),
  hour timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 1,
  PRIMARY KEY (key_hash, hour)
);
CREATE INDEX public_booking_attempts_hour ON public_booking_attempts (hour);
