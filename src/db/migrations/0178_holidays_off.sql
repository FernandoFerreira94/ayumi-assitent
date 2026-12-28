-- Feriados como folga: opção do estabelecimento (ligada para todos), o feriado como linha de `blocks`
-- (dia inteiro, do salão todo; external_uid = a data) e o aviso de 7 dias antes, que guarda a resposta.
-- Só acrescenta; o código antigo ignora as colunas novas e lê as folgas como bloqueios comuns.
-- O índice único (tenant_id, external_uid) de 0032 já impede duas folgas na mesma data.
-- Rollback:
--   DELETE FROM blocks WHERE source = 'holiday';
--   DELETE FROM owner_notices WHERE kind = 'holiday_off';
--   ALTER TABLE blocks DROP CONSTRAINT blocks_source_check,
--     ADD CONSTRAINT blocks_source_check CHECK (source IN ('app', 'google', 'icloud'));
--   ALTER TABLE owner_notices DROP COLUMN answered_at, DROP CONSTRAINT owner_notices_kind_check,
--     ADD CONSTRAINT owner_notices_kind_check CHECK (kind IN ('day_off', 'morning', 'day_end', 'week', 'holiday', 'good_morning'));
--   ALTER TABLE tenants DROP COLUMN holidays_off;
--   REVOKE DELETE ON fixed_slot_misses FROM app_user;

ALTER TABLE tenants ADD COLUMN holidays_off boolean NOT NULL DEFAULT true;
GRANT UPDATE (holidays_off) ON tenants TO app_user;
-- Abrir um feriado apaga o aviso "dia bloqueado" do horário fixo, para o robô tentar de novo
GRANT DELETE ON fixed_slot_misses TO app_user;
ALTER TABLE blocks DROP CONSTRAINT blocks_source_check;
ALTER TABLE blocks ADD CONSTRAINT blocks_source_check CHECK (source IN ('app', 'google', 'icloud', 'holiday'));
ALTER TABLE owner_notices ADD COLUMN answered_at timestamptz;
ALTER TABLE owner_notices DROP CONSTRAINT owner_notices_kind_check;
ALTER TABLE owner_notices ADD CONSTRAINT owner_notices_kind_check
  CHECK (kind IN ('day_off', 'morning', 'day_end', 'week', 'holiday', 'good_morning', 'holiday_off'));
