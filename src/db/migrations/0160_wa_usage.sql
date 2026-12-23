-- 0160 · Uso do WhatsApp pago pela Bubbly (23/12): uma linha por envio, reservada antes e acertada depois.
-- Spec: docs/superpowers/specs/2026-12-22-whatsapp-gupshup-pacotes-design.md §7.1.
-- units = peso do envio (aviso 1, marketing 10); franchise = franquia do plano na hora, para o mês passado
-- não mudar quando o salão troca de faixa. Escrita só do dono do banco; app_user apenas lê a própria linha.
-- Também passa a aceitar o provedor 'gupshup' (ainda sem adaptador: o salão fica sem porta).
-- Só aditiva: tabela nova e CHECK mais largo.
-- Rollback (só depois de reverter o código e sem salão em 'gupshup'):
--   DROP TABLE wa_usage;
--   ALTER TABLE tenants DROP CONSTRAINT tenants_whatsapp_provider_check;
--   ALTER TABLE tenants ADD CONSTRAINT tenants_whatsapp_provider_check CHECK (whatsapp_provider IN ('evolution', 'meta'));

CREATE TABLE wa_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('notice', 'marketing')),
  units integer NOT NULL CHECK (units > 0),
  franchise integer NOT NULL CHECK (franchise >= 0),
  status text NOT NULL CHECK (status IN ('reserved', 'sent', 'released')),
  external_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wa_usage_tenant_created ON wa_usage (tenant_id, created_at);
CREATE INDEX wa_usage_tenant_external ON wa_usage (tenant_id, external_id) WHERE external_id IS NOT NULL;

GRANT SELECT ON wa_usage TO app_user;
ALTER TABLE wa_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON wa_usage FOR SELECT TO app_user
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE tenants DROP CONSTRAINT tenants_whatsapp_provider_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_whatsapp_provider_check
  CHECK (whatsapp_provider IN ('evolution', 'meta', 'gupshup'));
