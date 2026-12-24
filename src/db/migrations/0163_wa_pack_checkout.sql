-- 0163 · Compra de pacote de mensagens e avisos do saldo (23/12).
-- Spec: docs/superpowers/specs/2026-12-22-whatsapp-gupshup-pacotes-design.md §7.1 e §7.2.
-- method e checkout_url: forma escolhida e link do Mercado Pago, para o clique repetido reusar a compra pendente.
-- wa_usage_alerts: um aviso por mês, nível e limite. O limite entra na chave porque comprar um pacote
-- aumenta o limite, e a segunda parada no mesmo mês precisa avisar de novo.
-- Sem policy nem grant: só o dono do banco (worker) lê e escreve.
-- Só aditiva: duas colunas nulas e uma tabela nova.
-- Rollback (só depois de reverter o código):
--   DROP TABLE wa_usage_alerts;
--   ALTER TABLE billing_message_packs DROP COLUMN checkout_url, DROP COLUMN method;

ALTER TABLE billing_message_packs
  ADD COLUMN method text CHECK (method IN ('pix', 'card')),
  ADD COLUMN checkout_url text;

CREATE TABLE wa_usage_alerts (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  month text NOT NULL,
  level text NOT NULL CHECK (level IN ('warn', 'stop')),
  usage_limit integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, month, level, usage_limit)
);

ALTER TABLE wa_usage_alerts ENABLE ROW LEVEL SECURITY;
