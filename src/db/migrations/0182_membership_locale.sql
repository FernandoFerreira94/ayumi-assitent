-- Idioma escolhido por cada pessoa (nulo = nunca escolheu: o app fica em português).
-- Para desfazer: ALTER TABLE memberships DROP COLUMN locale;
ALTER TABLE memberships ADD COLUMN locale text CHECK (locale IN ('pt-BR', 'en', 'es'));
