import "server-only";
import { withTenant } from "@/db/client";
import { agendaChangeAvisos, type Aviso } from "@/features/notifications/core";
import type { Member } from "@/features/push/recipients";
import { bellItems } from "./changes";
import { bellChangesSince, listAgendaChanges, professionalNames } from "./store";

/** Linhas do sino com o que mudaram na agenda de quem olha. `withOwnRow`: ver `bellItems`. */
export async function loadAgendaChangeAvisos(
  viewer: Member & { tenantId: string },
  now: Date,
  withOwnRow: ReadonlySet<string>,
): Promise<Aviso[]> {
  // Recepção não recebe estes avisos: nem vai ao banco
  if (viewer.role === "reception") return [];
  return withTenant(viewer.tenantId, async (tx) => {
    const items = bellItems(viewer, await listAgendaChanges(tx, now, bellChangesSince(now)), withOwnRow);
    return items.length ? agendaChangeAvisos(items, await professionalNames(tx)) : [];
  });
}
