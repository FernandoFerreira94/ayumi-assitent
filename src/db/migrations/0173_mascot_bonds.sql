-- Intimidade com o mascote: dias de uso por pessoa e mascote, e o modo "Mais formal".
-- Para desfazer: remover a tabela mascot_bonds e a coluna memberships.mascot_formal (nada mais depende delas).
CREATE TABLE mascot_bonds (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  mascot text NOT NULL,
  days integer NOT NULL DEFAULT 1 CHECK (days > 0),
  last_day date NOT NULL,
  PRIMARY KEY (user_id, mascot)
);
ALTER TABLE mascot_bonds ENABLE ROW LEVEL SECURITY; -- sem policy: só o papel dono, como memberships
ALTER TABLE memberships ADD COLUMN mascot_formal boolean NOT NULL DEFAULT false;
