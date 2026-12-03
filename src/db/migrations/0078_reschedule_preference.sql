-- 0078 · Dia/horário que a cliente pediu ao remarcar pelo WhatsApp (03/12). O card "Quer remarcar" mostra o pedido
-- e os horários livres mais perto dele; tudo zera quando o horário muda (SCHEDULE_RESET).
-- Número 0078: 0073–0077 estão reservadas pelo plano Empresa (branch claude/empresa).
-- Só colunas novas, nulas: o código antigo ignora. GRANT e RLS de appointments já valem para a tabela inteira.
-- Rollback (só depois de reverter o código):
--   ALTER TABLE appointments DROP COLUMN reschedule_pref_date, DROP COLUMN reschedule_pref_time,
--     DROP COLUMN reschedule_pref_period, DROP COLUMN reschedule_pref_at;
ALTER TABLE appointments
  ADD COLUMN reschedule_pref_date date,
  ADD COLUMN reschedule_pref_time text,
  ADD COLUMN reschedule_pref_period text,
  ADD COLUMN reschedule_pref_at timestamptz;
ALTER TABLE appointments ADD CONSTRAINT appointments_reschedule_pref_time_fmt
  CHECK (reschedule_pref_time IS NULL OR reschedule_pref_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE appointments ADD CONSTRAINT appointments_reschedule_pref_period_ok
  CHECK (reschedule_pref_period IS NULL OR reschedule_pref_period IN ('manha', 'tarde', 'noite'));
