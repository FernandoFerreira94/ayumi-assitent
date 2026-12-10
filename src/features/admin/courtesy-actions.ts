"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { grantCourtesy } from "@/features/billing/courtesy";
import { createMercadoPagoBilling } from "@/features/billing/mercadopago-billing";
import type { ActionResult } from "@/lib/errors";
import { logAdminAccess } from "./audit";
import { runAdminCourtesy } from "./courtesy-core";
import { notifyCourtesyOwner } from "./courtesy-notify";
import { requireAdmin } from "./guard";

/**
 * Admin concede cortesia a um estabelecimento (14 dias, 1, 2 ou 3 meses), com motivo obrigatório.
 * `notify` avisa o responsável por push e e-mail. A cobrança volta sozinha no fim (`resumeEndedCourtesies`).
 */
export async function grantCourtesyAdminAction(input: {
  tenantId: unknown;
  days: unknown;
  reason: unknown;
  notify: unknown;
}): Promise<ActionResult<{ endsAt: string }>> {
  const { userId } = await requireAdmin();
  const r = await runAdminCourtesy(
    {
      grant: (i, now) =>
        grantCourtesy(getDb(), createMercadoPagoBilling(), { ...i, source: "admin" }, now),
      audit: logAdminAccess,
      notifyOwner: notifyCourtesyOwner,
    },
    { userId },
    input,
    new Date(),
  );
  if (r.ok) revalidatePath("/admin/assinantes");
  return r;
}
