import "server-only";
import { billingEnabled } from "@/features/billing/flags";
import { CourtesyError } from "@/features/billing/courtesy";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import type { AdminAction } from "./audit";
import { courtesySchema } from "./courtesy-rules";

export type AdminCourtesyDeps = {
  grant: (i: { tenantId: string; days: 14 | 30 | 60 | 90; reason: string; grantedBy: string }, now: Date) => Promise<{ endsAt: Date }>;
  audit: (i: { userId: string; action: AdminAction; target: string }) => Promise<void>;
  /** Avisa o responsável; falhar não desfaz a cortesia. */
  notifyOwner: (tenantId: string, endsAt: Date) => Promise<void>;
};

const pgCode = (e: unknown): string | undefined => {
  const x = e as { code?: string; cause?: { code?: string } } | null;
  return x?.code ?? x?.cause?.code;
};

/**
 * Concede a cortesia pedida pelo admin (já autenticado por quem chama). Valida, concede, grava o registro do painel
 * e só então avisa o responsável (se pedido). Chave de cobrança desligada = indisponível, sem tocar em nada.
 */
export async function runAdminCourtesy(
  deps: AdminCourtesyDeps,
  admin: { userId: string },
  raw: unknown,
  now: Date,
): Promise<ActionResult<{ endsAt: string }>> {
  if (!billingEnabled()) return fail("BILLING_UNAVAILABLE");
  const p = courtesySchema.safeParse(raw);
  if (!p.success) {
    const field = String(p.error.issues[0]?.path[0] ?? "");
    return field === "tenantId" ? fail("NOT_FOUND") : fail("VALIDATION", field);
  }
  const { tenantId, days, reason, notify } = p.data;

  let endsAt: Date;
  try {
    ({ endsAt } = await deps.grant({ tenantId, days, reason, grantedBy: admin.userId }, now));
  } catch (e) {
    if (e instanceof CourtesyError) return fail("BILLING_UNAVAILABLE");
    if (pgCode(e) === "23503") return fail("NOT_FOUND"); // estabelecimento (ou admin) que não existe
    log("error", "admin_courtesy_failed", errCode(e));
    return fail("UNKNOWN");
  }
  await deps.audit({ userId: admin.userId, action: "courtesy_granted", target: tenantId });
  if (notify) {
    try {
      await deps.notifyOwner(tenantId, endsAt);
    } catch (e) {
      log("warn", "admin_courtesy_notify_failed", errCode(e));
    }
  }
  return ok({ endsAt: endsAt.toISOString() });
}

