import "server-only";
import { sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { sendEmail } from "@/lib/email";
import { errCode, log } from "@/lib/log";
import { courtesyEmail } from "./courtesy-rules";

const dayMonth = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/**
 * Avisa só o responsável (push do celular e e-mail), nunca os clientes finais. Chamar depois de gravar a cortesia:
 * cada canal falha sozinho e só vira log (sem e-mail nem texto). Lança só se nenhum canal conseguir sair.
 */
export async function notifyCourtesyOwner(tenantId: string, endsAt: Date): Promise<void> {
  let reached = 0;
  let tried = 0;

  const push = pushFromEnv();
  if (push) {
    tried++;
    try {
      const run = await withTenant(tenantId, (tx) =>
        sendToAll(tx, push, {
          title: "Você ganhou uma cortesia",
          body: `Sem cobrança até ${dayMonth.format(endsAt)}. A cobrança volta sozinha no fim.`,
          url: "/ajustes/plano",
          tag: "plano-cortesia",
        }),
      );
      if (run.sent > 0) reached++;
    } catch (e) {
      log("warn", "admin_courtesy_push_failed", errCode(e));
    }
  }

  tried++;
  try {
    const rows = await getDb().execute<{ email: string }>(sql`
      select u.email from memberships m join "user" u on u.id = m.user_id
      where m.tenant_id = ${tenantId} and m.role = 'owner'`);
    const mail = courtesyEmail({ endsAt });
    for (const r of rows) if (await sendEmail({ to: r.email, ...mail })) reached++;
  } catch (e) {
    log("warn", "admin_courtesy_email_failed", errCode(e));
  }

  if (tried > 0 && reached === 0) throw new Error("admin_courtesy_notify_unreached");
}
