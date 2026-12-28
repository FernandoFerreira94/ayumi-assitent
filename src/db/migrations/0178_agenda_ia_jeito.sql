-- Jeito de falar da Bubbly: personalidade, emojis e liga/desliga das regras do estabelecimento.
-- Só acrescenta colunas com padrão; o código antigo as ignora.
-- Rollback: ALTER TABLE ai_agent_config DROP COLUMN tone, DROP COLUMN emoji, DROP COLUMN rules_on;

ALTER TABLE ai_agent_config
  ADD COLUMN tone text NOT NULL DEFAULT 'acolhedora' CHECK (tone IN ('acolhedora','delicada','animada','direta','formal')),
  ADD COLUMN emoji text NOT NULL DEFAULT 'poucos' CHECK (emoji IN ('nenhum','poucos','bastante')),
  ADD COLUMN rules_on boolean NOT NULL DEFAULT true;
