import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, products } from "@/db/schema";
import { setStatus } from "@/features/appointments/core";
import { lockTenant } from "@/features/blocks/core";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { confirmConsumption } from "./core";
import type { UsedItem } from "./rules";

export type ConcludeLine = Pick<UsedItem, "productId" | "qty" | "kind" | "origin">;

/**
 * Conclui o horário e lança o que foi usado, tudo na mesma transação: se o horário não pode ser concluído
 * (ainda não começou), nada é lançado. Horário já concluído só recebe os lançamentos (consumo depois do fato).
 * O preço vem sempre do produto no servidor; item Cliente de produto sem preço é recusado.
 */
export async function concludeWithProducts(
  tx: Tx,
  input: { tenantId: string; appointmentId: string; lines: ConcludeLine[]; userId: string; now?: Date },
): Promise<ActionResult<{ debited: number; pendingClient: number }>> {
  // Salão antes do horário, a ordem de quem marca pagamento e do Desfazer: ao contrário daria deadlock
  await lockTenant(tx, input.tenantId);
  const [appt] = await tx
    .select({ status: appointments.status })
    .from(appointments)
    .where(eq(appointments.id, input.appointmentId));
  if (!appt) return fail("NOT_FOUND");
  if (appt.status === "cancelled" || appt.status === "no_show") return fail("APPOINTMENT_CLOSED");

  const found = input.lines.length
    ? await tx
        .select({ id: products.id, priceCents: products.priceCents, active: products.active })
        .from(products)
        .where(
          and(
            eq(products.tenantId, input.tenantId),
            inArray(
              products.id,
              input.lines.map((l) => l.productId),
            ),
          ),
        )
    : [];
  const byId = new Map(found.map((p) => [p.id, p]));
  const items: UsedItem[] = [];
  for (const l of input.lines) {
    const p = byId.get(l.productId);
    if (!p || !p.active) return fail("NOT_FOUND");
    if (l.kind === "client" && p.priceCents == null) return fail("VALIDATION", "kind");
    items.push({ ...l, priceCents: p.priceCents });
  }

  if (appt.status !== "done") {
    const res = await setStatus(tx, input.appointmentId, "done", input.now ?? new Date(), input.userId);
    if (!res.ok) return res;
  }
  const summary = await confirmConsumption(tx, {
    tenantId: input.tenantId,
    appointmentId: input.appointmentId,
    items,
    createdBy: input.userId,
  });
  return ok(summary);
}
