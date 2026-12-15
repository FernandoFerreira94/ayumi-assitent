import { and, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { pushSubscriptions } from "@/db/schema";
import { countPendencias, listPendencias } from "@/features/appointments/pendencias";
import { PushGoneError, type PushPayload, type PushPort, type PushSub } from "./port";
import type { Member } from "./recipients";

export async function saveSubscription(tx: Tx, tenantId: string, userId: string, sub: PushSub) {
  await tx
    .insert(pushSubscriptions)
    .values({ tenantId, userId, ...sub })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { tenantId, userId, p256dh: sub.p256dh, auth: sub.auth },
    });
}

export async function removeSubscription(tx: Tx, userId: string, endpoint: string) {
  await tx
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
}

export async function hasSubscription(tx: Tx, userId: string): Promise<boolean> {
  const r = await tx
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
    .limit(1);
  return r.length > 0;
}

export function pendenciasText(n: number): string {
  return n === 1 ? "Você tem 1 pendência na agenda." : `Você tem ${n} pendências na agenda.`;
}

export type PushRun = { sent: number; removed: number; failed: number };

/**
 * Avisa o estúdio se houver pendências. Inscrições mortas são apagadas; falhas não propagam.
 * A contagem é do salão todo: aparelhos de profissionais (`members` com papel professional) não recebem.
 * Sem `members`, ou aparelho de login fora da equipe, recebe como antes.
 */
export async function notifyPendencias(
  tx: Tx,
  port: PushPort,
  now: Date,
  googleProfessionalIds: string[],
  members?: readonly Member[],
): Promise<PushRun> {
  const n = countPendencias(await listPendencias(tx, now, googleProfessionalIds));
  if (n === 0) return { sent: 0, removed: 0, failed: 0 };
  const skip = new Set((members ?? []).filter((m) => m.role === "professional").map((m) => m.userId));
  return sendToAll(tx, port, { title: "bubbly", body: pendenciasText(n), url: "/pendencias" }, undefined, skip);
}

/**
 * Manda o aviso para os aparelhos inscritos do estúdio (o da transação); com função, o texto varia por pessoa.
 * Com `only` (ids de login), só esses logins recebem; sem ele, todos (ver recipients.ts para quem escolher).
 */
export async function sendToAll(
  tx: Tx,
  port: PushPort,
  payload: PushPayload | ((sub: { userId: string }) => PushPayload),
  only?: ReadonlySet<string>,
  /** Logins que não recebem (mesmo sem `only`). */
  skip?: ReadonlySet<string>,
): Promise<PushRun> {
  const run: PushRun = { sent: 0, removed: 0, failed: 0 };
  const subs = await tx.select().from(pushSubscriptions);
  for (const s of subs) {
    if (only && !only.has(s.userId)) continue;
    if (skip?.has(s.userId)) continue;
    try {
      await port.send(s, typeof payload === "function" ? payload(s) : payload);
      run.sent++;
    } catch (e) {
      if (e instanceof PushGoneError) {
        await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
        run.removed++;
      } else run.failed++;
    }
  }
  return run;
}
