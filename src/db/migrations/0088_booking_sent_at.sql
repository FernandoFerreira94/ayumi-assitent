-- 0088 · Mensagens ao cliente no cartão do agendamento (03/12): quando a mensagem de agendamento saiu, para a
-- folha mostrar "Enviada às…" ou "Não foi enviada" e o estabelecimento mandar na mão. Só coluna nova.
ALTER TABLE appointments ADD COLUMN booking_sent_at timestamptz;
-- Horários futuros: a 1ª mensagem automática do horário (agendamento, ou o agendamento que valeu como 1º aviso)
UPDATE appointments a SET booking_sent_at = m.first_at
FROM (
  SELECT appointment_id, min(created_at) AS first_at FROM messages
  WHERE direction = 'out' AND kind IN ('auto_reply', 'reminder') AND appointment_id IS NOT NULL
  GROUP BY appointment_id
) m
WHERE m.appointment_id = a.id AND a.starts_at > now();
