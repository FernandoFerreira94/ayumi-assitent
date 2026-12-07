-- 0100 · Aniversário da cliente (onda 1): dia e mês, sem ano (a cliente não precisa dizer a idade).
-- Só colunas novas anuláveis; nenhum dado existente muda. Os dois vêm juntos ou nenhum.
-- Dia válido para o mês, com 29/02 aceito (em ano não bissexto o aniversário cai em 28/02, regra no app).
ALTER TABLE clients ADD COLUMN birth_day smallint;
ALTER TABLE clients ADD COLUMN birth_month smallint;
ALTER TABLE clients ADD CONSTRAINT clients_birthday_check CHECK (
  (birth_day IS NULL AND birth_month IS NULL)
  OR (
    birth_day IS NOT NULL AND birth_month IS NOT NULL
    AND birth_month BETWEEN 1 AND 12
    AND birth_day BETWEEN 1 AND (CASE WHEN birth_month = 2 THEN 29 WHEN birth_month IN (4, 6, 9, 11) THEN 30 ELSE 31 END)
  )
);
