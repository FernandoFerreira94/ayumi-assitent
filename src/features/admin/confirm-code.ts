import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { getDb } from "@/db/client";
import { auth } from "@/lib/auth";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { logAdminAccess } from "./audit";
import { codeLockedUntil, parseTotp, LOCK_WINDOW_MS } from "./confirm-code-rules";

const apiCode = (e: unknown) => (e as { body?: { code?: string } })?.body?.code ?? "";

async function recentFailures(userId: string, now: Date): Promise<Date[]> {
  const since = new Date(now.getTime() - LOCK_WINDOW_MS).toISOString();
  const rows = await getDb().execute<{ created_at: string | Date }>(
    sql`select created_at from admin_audit_log
        where user_id = ${userId} and action = 'step_up_failed' and created_at > ${since}`,
  );
  return rows.map((r) => new Date(r.created_at));
}

/**
 * Confere o código do app autenticador do dono, na hora de uma ação sensível (conectar ou trocar a conta que
 * recebe as assinaturas). Não libera nada por tempo: cada ação pede o código de novo. 5 erros em 15 minutos
 * travam por 15 minutos, e uma tentativa por vez (várias em paralelo furariam a contagem).
 */
export async function confirmAdminCode(userId: string, rawCode: unknown): Promise<ActionResult> {
  const code = parseTotp(rawCode);
  if (!code) return fail("ADMIN_CODE_INVALID", "code");
  const r = await getDb().transaction(async (tx): Promise<ActionResult | null> => {
    const slot = await tx.execute<{ ok: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext(${`admin_code:${userId}`})) as ok`,
    );
    if (!slot[0]?.ok) return null;
    if (codeLockedUntil(await recentFailures(userId, new Date()), new Date())) return fail("ADMIN_CODE_LOCKED");
    try {
      await auth.api.verifyTOTP({ body: { code }, headers: await headers() });
    } catch (e) {
      const c = apiCode(e);
      if (c.includes("NOT_ENABLED")) return fail("ADMIN_2FA_OFF");
      if (c.startsWith("INVALID")) {
        await logAdminAccess({ userId, action: "step_up_failed" });
        return fail("ADMIN_CODE_INVALID", "code");
      }
      log("warn", "admin_code_error", errCode(e));
      return fail("UNKNOWN");
    }
    await logAdminAccess({ userId, action: "step_up_ok" });
    return ok();
  });
  return r ?? fail("ADMIN_CODE_BUSY");
}
