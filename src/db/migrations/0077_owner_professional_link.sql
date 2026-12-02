-- 0077 · Equipe: donas sem profissional ligada (cadastros feitos depois da 0073, que só ligou as que já existiam).
-- Liga a dona à profissional padrão do salão (a primeira ativa; cria uma com o nome da dona se o salão não tem
-- nenhuma, via default_professional_id). Idempotente (só mexe em professional_id null) e não apaga nada.
-- Não toma a profissional que já está ligada a outro login: essa dona continua sem ligação.
UPDATE memberships m
SET professional_id = default_professional_id(m.tenant_id)
WHERE m.role = 'owner'
  AND m.professional_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM memberships o
    WHERE o.user_id <> m.user_id
      AND o.professional_id = default_professional_id(m.tenant_id)
  );
