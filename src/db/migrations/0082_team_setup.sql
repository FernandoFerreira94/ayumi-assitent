-- 0082 · Segmento 1 (Empresa): passo a passo de configuração da equipe (prancha tela 7).
-- Idempotente (ADD COLUMN IF NOT EXISTS) e não apaga nada. Salões que já existem: nada respondido, nada visto,
-- nada dispensado (o passo a passo só aparece para quem é Empresa ou responder "com equipe").
ALTER TABLE tenant_features ADD COLUMN IF NOT EXISTS works_with_team boolean NOT NULL DEFAULT false;
ALTER TABLE tenant_features ADD COLUMN IF NOT EXISTS features_seen_at timestamptz;
ALTER TABLE tenant_features ADD COLUMN IF NOT EXISTS team_setup_dismissed_at timestamptz;
