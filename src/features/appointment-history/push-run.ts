import "server-only";
import { and, asc, eq, getTableColumns, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { appointmentEvents, appointments, clients } from "@/db/schema";
import { agendaChangeUrl } from "@/features/notifications/core";
import { sendToAll, type PushRun } from "@/features/push/core";
import type { PushPayload, PushPort } from "@/features/push/port";
import type { Member } from "@/features/push/recipients";
import { membersOf } from "@/features/team/membership";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { changeText, netChangeFor, SCHEDULE_KINDS, sinceOwnChange } from "./changes";
import { mayRingNow, UNDO_SETTLE_MS } from "./push-rules";
import { professionalNames } from "./store";
import type { EventRow } from "./text";

/** Mudança mais velha que isto já não é novidade: fica só no sino. */
const STALE_MS = 24 * 3_600_000;

// Literal (não parâmetro) para o Postgres casar com o índice parcial appointment_events_to_notify
const toNotify = and(isNull(appointmentEvents.notifiedAt), sql`${appointmentEvents.authorKind} = 'staff'`);

type Pending = { clientName: string; rows: EventRow[] };

/** Trava e devolve, por horário, todas as linhas sem aviso dos horários em que a equipe mexeu. */
async function lockPending(tx: Tx): Promise<Pending[]> {
  const touched = tx.select({ id: appointmentEvents.appointmentId }).from(appointmentEvents).where(toNotify);
  const found = await tx
    .select({ event: getTableColumns(appointmentEvents), clientName: clients.name })
    .from(appointmentEvents)
    .innerJoin(appointments, eq(appointments.id, appointmentEvents.appointmentId))
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(and(isNull(appointmentEvents.notifiedAt), inArray(appointmentEvents.appointmentId, touched)))
    .orderBy(asc(appointmentEvents.id))
    .for("update", { of: appointmentEvents, skipLocked: true });

  const groups = new Map<string, Pending>();
  for (const { event, clientName } of found) {
    const group = groups.get(event.appointmentId) ?? { clientName, rows: [] };
    group.rows.push(event);
    groups.set(event.appointmentId, group);
  }
  return [...groups.values()];
}

/** As linhas de agenda a partir da primeira da equipe: o que veio antes (link, sistema) já teve aviso próprio. */
function teamChanges(rows: readonly EventRow[]): readonly EventRow[] {
  const schedule = rows.filter((r) => (SCHEDULE_KINDS as readonly string[]).includes(r.kind));
  const start = schedule.findIndex((r) => r.authorKind === "staff");
  return start < 0 ? [] : schedule.slice(start);
}

type Verdict = "wait" | "silent" | "ring";

/** `changes`: saída de `teamChanges` para o horário. */
function verdictFor(changes: readonly EventRow[], now: Date): Verdict {
  const first = changes[0];
  const last = changes.at(-1);
  // Se quem mexeu por último não foi a equipe, o caminho dessa pessoa já avisou
  if (!first || !last || last.authorKind !== "staff") return "silent";
  if (now.getTime() - last.createdAt.getTime() < UNDO_SETTLE_MS) return "wait";
  if (last.toStartsAt <= now || now.getTime() - last.createdAt.getTime() > STALE_MS) return "silent";
  // Horário que já passou (de onde saiu) não tem pressa nenhuma
  const starts = [first.fromStartsAt, last.toStartsAt].filter((d): d is Date => d !== null && d > now);
  return mayRingNow(now, starts) ? "ring" : "wait";
}

/** O aviso de um horário para cada login que tem novidade nele. */
function noticesFor(
  { clientName, changes }: { clientName: string; changes: readonly EventRow[] },
  members: readonly Member[],
  names: ReadonlyMap<string, string>,
): [userId: string, payload: PushPayload][] {
  return members.flatMap((member) => {
    const { userId, role, professionalId } = member;
    if (role === "reception" || !professionalId) return [];
    // Parte do que a pessoa já sabe; se a última mudança é dela, não sobra nada para avisar
    const net = netChangeFor(professionalId, sinceOwnChange(userId, changes));
    if (!net) return [];
    return [[userId, { ...changeText(net, firstName(clientName), names), url: agendaChangeUrl(net) }]];
  });
}

/** Várias mudanças para a mesma pessoa viram um aviso só, para não encher a tela. */
const bundle = (payloads: readonly PushPayload[]): PushPayload => ({
  ...(payloads.length === 1
    ? payloads[0]!
    : { title: `${payloads.length} mudanças na sua agenda`, body: "Toque para ver no sino.", url: "/agenda" }),
  tag: "agenda-mudou",
});

/**
 * Marca como tratado o que já pode ser e devolve os avisos de cada pessoa. A marca é gravada antes do envio de
 * propósito: melhor perder um push (a mudança fica no sino) do que repetir.
 */
async function claimNotices(tx: Tx, members: readonly Member[], now: Date): Promise<Map<string, PushPayload[]>> {
  const names = await professionalNames(tx);
  const perUser = new Map<string, PushPayload[]>();
  const done: number[] = [];
  for (const { clientName, rows } of await lockPending(tx)) {
    const changes = teamChanges(rows);
    const verdict = verdictFor(changes, now);
    if (verdict === "wait") continue;
    done.push(...rows.map((r) => r.id));
    if (verdict === "silent") continue;
    for (const [userId, payload] of noticesFor({ clientName, changes }, members, names)) {
      perUser.set(userId, [...(perUser.get(userId) ?? []), payload]);
    }
  }
  if (done.length) {
    await tx.update(appointmentEvents).set({ notifiedAt: now }).where(inArray(appointmentEvents.id, done));
  }
  return perUser;
}

/** Uma rodada em todos os salões com mudança da equipe por avisar. Erro de um não para os outros. */
export async function runAgendaChangePush(push: PushPort, now = new Date()): Promise<PushRun> {
  const settled = new Date(now.getTime() - UNDO_SETTLE_MS);
  const tenants = await getDb()
    .selectDistinct({ id: appointmentEvents.tenantId })
    .from(appointmentEvents)
    .where(and(toNotify, lte(appointmentEvents.createdAt, settled)));

  const total: PushRun = { sent: 0, removed: 0, failed: 0 };
  for (const { id } of tenants) {
    try {
      const members = await membersOf(id);
      const perUser = await withTenant(id, (tx) => claimNotices(tx, members, now));
      for (const [userId, payloads] of perUser) {
        // Os avisos já estão marcados: a falha de uma pessoa não pode tirar o das outras
        try {
          const r = await withTenant(id, (tx) => sendToAll(tx, push, bundle(payloads), new Set([userId])));
          total.sent += r.sent;
          total.removed += r.removed;
          total.failed += r.failed;
        } catch (e) {
          log("error", "agenda_changes_push_failed", { tenant: id, ...errCode(e) });
          total.failed++;
        }
      }
    } catch (e) {
      log("error", "agenda_changes_tenant_failed", { tenant: id, ...errCode(e) });
      total.failed++;
    }
  }
  return total;
}
