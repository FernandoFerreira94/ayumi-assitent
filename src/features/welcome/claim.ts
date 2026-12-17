import "server-only";
// Registro de envio único das boas-vindas: uma linha por estabelecimento e canal, só o servidor acessa.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

export type WelcomeChannel = "email" | "whatsapp";

/**
 * Reserva o envio. `true` só para quem ganhou a reserva; o INSERT atômico (PK tenant+canal)
 * garante uma mensagem só mesmo com dois toques ou dois ganchos ao mesmo tempo.
 * Conta de teste (`billing_test`) nunca reserva.
 */
export async function claimWelcome(tenantId: string, channel: WelcomeChannel): Promise<boolean> {
  const rows = await getDb().execute<{ tenant_id: string }>(sql`
    insert into welcome_deliveries (tenant_id, channel)
    select t.id, ${channel} from tenants t where t.id = ${tenantId} and not t.billing_test
    on conflict do nothing
    returning tenant_id`);
  return rows.length > 0;
}

export async function markWelcomeSent(tenantId: string, channel: WelcomeChannel): Promise<void> {
  await getDb().execute(sql`
    update welcome_deliveries set sent_at = now() where tenant_id = ${tenantId} and channel = ${channel}`);
}
