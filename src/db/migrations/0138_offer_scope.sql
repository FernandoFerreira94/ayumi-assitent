-- 0138 · Planos por profissional (Empresa): pacote e promoção podem valer só para profissionais escolhidas.
-- null = salão todo (o que já existe continua igual). Idempotente e não apaga nada.

-- Alvo da FK composta: quem criou tem que ser do mesmo salão.
CREATE UNIQUE INDEX IF NOT EXISTS professionals_tenant_id_id ON professionals (tenant_id, id);

ALTER TABLE package_templates ADD COLUMN IF NOT EXISTS professional_ids uuid[];
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS professional_ids uuid[];
ALTER TABLE client_packages ADD COLUMN IF NOT EXISTS professional_ids uuid[];
ALTER TABLE package_templates ADD COLUMN IF NOT EXISTS created_by_professional_id uuid;
ALTER TABLE promotions ADD COLUMN IF NOT EXISTS created_by_professional_id uuid;
-- null = segue o vínculo (parceira e aluguel podem; funcionária não)
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS can_own_offers boolean;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'package_templates_created_by_professional_fk') THEN
    ALTER TABLE package_templates ADD CONSTRAINT package_templates_created_by_professional_fk
      FOREIGN KEY (tenant_id, created_by_professional_id) REFERENCES professionals (tenant_id, id)
      ON DELETE SET NULL (created_by_professional_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promotions_created_by_professional_fk') THEN
    ALTER TABLE promotions ADD CONSTRAINT promotions_created_by_professional_fk
      FOREIGN KEY (tenant_id, created_by_professional_id) REFERENCES professionals (tenant_id, id)
      ON DELETE SET NULL (created_by_professional_id);
  END IF;
END $$;

GRANT UPDATE (professional_ids) ON package_templates TO app_user;
GRANT UPDATE (professional_ids) ON promotions TO app_user;
GRANT UPDATE (professional_ids) ON client_packages TO app_user;
