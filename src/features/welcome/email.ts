import "server-only";
// Boas-vindas por e-mail. Nunca lança nem atrasa o cadastro; o registro de envio único evita repetir entre os ganchos.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { welcomeEmail } from "@/features/auth/emails";
import { getSupportPhone } from "@/features/support/contact";
import { sendEmail } from "@/lib/email";
import { errCode, log } from "@/lib/log";
import { claimWelcome, markWelcomeSent } from "./claim";

/**
 * Ordem: conta confirmada e dona de um estabelecimento → reserva → envio → marca.
 * E-mail não confirmado ou convidado (sem estabelecimento próprio) não reserva nada.
 */
export async function sendWelcomeEmail(userId: string): Promise<boolean> {
  try {
    const [row] = await getDb().execute<{ email: string; name: string | null; tenant_id: string }>(sql`
      select u.email, u.name, m.tenant_id
      from "user" u join memberships m on m.user_id = u.id and m.role = 'owner'
      where u.id = ${userId} and u."emailVerified"
      limit 1`);
    if (!row) return false;
    if (!(await claimWelcome(row.tenant_id, "email"))) return false;
    const sent = await sendEmail(welcomeEmail(row.email, row.name, await getSupportPhone()));
    if (sent) await markWelcomeSent(row.tenant_id, "email");
    return sent;
  } catch (e) {
    log("error", "welcome.email_failed", errCode(e));
    return false;
  }
}
