import "server-only";
import { and, desc, eq, gt, isNotNull } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { professionals, teamInvites } from "@/db/schema";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { membersOf } from "./membership";
import { can } from "./permissions";

/** Quanto tempo o "entrou na equipe" fica no sino. */
export const JOINED_WINDOW_HOURS = 72;

/** Convites usados nas últimas 72 h, com o nome de quem entrou (gerente e recepção sem agenda não têm nome próprio). */
export async function listRecentJoins(tx: Tx, now: Date): Promise<{ id: string; name: string; usedAt: Date }[]> {
  const since = new Date(now.getTime() - JOINED_WINDOW_HOURS * 3_600_000);
  const rows = await tx
    .select({
      id: teamInvites.id,
      role: teamInvites.role,
      usedAt: teamInvites.usedAt,
      name: professionals.displayName,
    })
    .from(teamInvites)
    .leftJoin(professionals, eq(professionals.id, teamInvites.professionalId))
    .where(and(isNotNull(teamInvites.usedAt), gt(teamInvites.usedAt, since)))
    .orderBy(desc(teamInvites.usedAt));
  return rows.map((r) => ({
    id: r.id,
    name: r.name ?? (r.role === "reception" ? "Recepção" : "Gerente"),
    usedAt: r.usedAt!,
  }));
}

/**
 * Push para quem cuida da equipe (dona e gerente): "{nome} entrou na equipe". Roda depois do aceite e nunca lança:
 * falha de aviso não desfaz a entrada (o sino mostra o mesmo aviso por 72 h).
 */
export async function notifyInviteJoined(tenantId: string, name: string, joinerUserId?: string): Promise<void> {
  try {
    const port = pushFromEnv();
    if (!port) return;
    const managers = new Set(
      (await membersOf(tenantId)).filter((m) => can(m.role, "team.manage") && m.userId !== joinerUserId).map((m) => m.userId),
    );
    if (!managers.size) return;
    await withTenant(tenantId, (tx) =>
      sendToAll(
        tx,
        port,
        { title: `${firstName(name)} entrou na equipe`, body: "Toque para ver a equipe", url: "/equipe", tag: "invite-joined" },
        managers,
      ),
    );
  } catch (e) {
    log("warn", "invite_joined_notify_failed", errCode(e));
  }
}
