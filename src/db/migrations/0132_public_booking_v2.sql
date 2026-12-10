-- 0132 · Agendamento online v2: período, pagar tudo, fila automática, reserva com pagamento e "lembrar neste celular".
-- Rollback: DROP TABLE IF EXISTS public_booking_devices;
--   ALTER TABLE waitlist_entries DROP COLUMN IF EXISTS invited_at;
--   ALTER TABLE appointments DROP COLUMN IF EXISTS public_hold_until;
--   ALTER TABLE tenants DROP COLUMN IF EXISTS public_waitlist_on, DROP COLUMN IF EXISTS public_pay_full, DROP COLUMN IF EXISTS public_window_days;
-- Só colunas novas com default ou nulas e uma tabela nova; nenhuma linha existente muda.

--   tenants.public_window_days   quantos dias à frente o link mostra horários: 7, 14 (padrão, como era) ou 30.
--   tenants.public_pay_full      o link oferece "pagar tudo agora" (só vale com agendamento na hora; a app grava false com "esperar ok").
--   tenants.public_waitlist_on   convite automático da fila quando abre horário (padrão ligado: mantém o comportamento atual).
ALTER TABLE tenants ADD COLUMN public_window_days smallint NOT NULL DEFAULT 14;
ALTER TABLE tenants ADD CONSTRAINT tenants_public_window_days_check CHECK (public_window_days IN (7, 14, 30));
ALTER TABLE tenants ADD COLUMN public_pay_full boolean NOT NULL DEFAULT false;
ALTER TABLE tenants ADD COLUMN public_waitlist_on boolean NOT NULL DEFAULT true;
GRANT UPDATE (public_window_days, public_pay_full, public_waitlist_on) ON tenants TO app_user;

--   appointments.public_hold_until  reserva do link aguardando pagamento até esta hora; nulo = nada reservado.
--   (app_user já tem UPDATE na tabela inteira desde a 0001: coluna nova entra no GRANT de tabela.)
ALTER TABLE appointments ADD COLUMN public_hold_until timestamptz;

--   waitlist_entries.invited_at  último convite por WhatsApp (limita a 1 a cada 24 h).
--   (app_user já tem UPDATE na tabela inteira desde a 0125: sem GRANT de coluna.)
ALTER TABLE waitlist_entries ADD COLUMN invited_at timestamptz;

--   public_booking_devices  "Lembrar neste celular": guarda só o SHA-256 do token do cookie, por estabelecimento e telefone.
CREATE TABLE public_booking_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX public_booking_devices_phone ON public_booking_devices (tenant_id, phone_e164);

GRANT SELECT, INSERT, UPDATE (last_used_at, expires_at), DELETE ON public_booking_devices TO app_user;
ALTER TABLE public_booking_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_booking_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public_booking_devices TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
