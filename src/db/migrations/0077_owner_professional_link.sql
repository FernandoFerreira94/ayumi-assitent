-- 0077 · Equipe: donas sem profissional ligada (cadastros feitos depois da 0073, que só ligou as que já existiam).
-- Liga a dona à profissional padrão do salão (a primeira ativa; cria uma com o nome da dona se o salão não tem
-- nenhuma, via default_professional_id). Idempotente (só mexe em professional_id null) e não apaga nada.
-- Não toma a profissional que já está ligada a outro login: essa dona continua sem ligação.
-- Salão com duas donas sem ligação: só uma por salão entra, sempre a mesma (a conta mais antiga; empate pelo id),
-- e a outra continua sem ligação (rodar de novo não muda nada, porque a padrão já é da primeira).
WITH escolhida AS (
  SELECT DISTINCT ON (m.tenant_id) m.user_id, m.tenant_id
  FROM memberships m
  JOIN "user" u ON u.id = m.user_id
  WHERE m.role = 'owner'
    AND m.professional_id IS NULL
  ORDER BY m.tenant_id, u."createdAt", m.user_id
)
UPDATE memberships m
SET professional_id = default_professional_id(m.tenant_id)
FROM escolhida e
WHERE m.user_id = e.user_id
  AND m.tenant_id = e.tenant_id
  AND NOT EXISTS (
    SELECT 1 FROM memberships o
    WHERE o.user_id <> m.user_id
      AND o.professional_id = default_professional_id(m.tenant_id)
  );
