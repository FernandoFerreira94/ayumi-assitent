-- 0139 · Papel Recepção (balcão) e quem registrou o pagamento.
ALTER TABLE memberships DROP CONSTRAINT IF EXISTS memberships_role_check;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_check
  CHECK (role IN ('owner', 'admin', 'professional', 'reception'));

-- A regra "profissional exige professional_id" (0075) fica como está: recepção pode vir sem.
ALTER TABLE team_invites DROP CONSTRAINT IF EXISTS team_invites_role_check;
ALTER TABLE team_invites ADD CONSTRAINT team_invites_role_check
  CHECK (role IN ('admin', 'professional', 'reception'));

-- Base do "Meu caixa": cada pessoa vê o que ela mesma registrou.
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS paid_by text;
