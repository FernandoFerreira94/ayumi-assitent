-- 0147 · Tour por página: quais páginas a pessoa já viu explicadas.
ALTER TABLE memberships ADD COLUMN page_tours_seen text[] NOT NULL DEFAULT '{}';
