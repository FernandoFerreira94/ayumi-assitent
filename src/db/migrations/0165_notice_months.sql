-- 0165 · Frases do mês: uma geração por mês para os avisos de todos os estabelecimentos, revisada no Admin.
-- Só aditiva (tabela nova). Rollback (só depois de reverter o código): DROP TABLE platform_notice_months;

-- Uma linha por mês, sem estabelecimento. Só o servidor lê e escreve: sem GRANT para app_user.
CREATE TABLE platform_notice_months (
  -- Sempre o dia 1
  month date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  status text NOT NULL CHECK (status IN ('generating', 'draft', 'approved', 'failed')),
  phrases jsonb NOT NULL DEFAULT '{}',
  generations int NOT NULL DEFAULT 0 CHECK (generations <= 3),
  claimed_at timestamptz,
  -- Preenchido = as frases valem para o sorteio, mesmo enquanto se gera de novo
  approved_at timestamptz,
  approved_by text,
  reminded_at timestamptz,
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cost_micros int NOT NULL DEFAULT 0,
  prompt_version text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE platform_notice_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_notice_months FORCE ROW LEVEL SECURITY;
CREATE POLICY server_owner ON platform_notice_months TO CURRENT_USER USING (true) WITH CHECK (true);
