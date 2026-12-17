-- 0147 · WhatsApp do suporte, editado em /admin/suporte. Linha única.
-- Sem GRANT para app_user: só o servidor lê e escreve. Sem linha = número padrão do código.
CREATE TABLE platform_support_contact (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  phone_e164 text NOT NULL CHECK (phone_e164 ~ '^\+55[0-9]{10,11}$'),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
