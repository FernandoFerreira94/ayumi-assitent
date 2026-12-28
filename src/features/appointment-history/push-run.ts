import "server-only";
import { and, asc, eq, getTableColumns, inArray, isNull, lte, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { appointmentEvents, appointments, clients, professionals } from "@/db/schema";
import { agendaChangeUrl } from "@/features/notifications/core";
import { sendToAll, type PushRun } from "@/features/push/core";
import type { PushPayload, PushPort } from "@/features/push/port";
import type { Member } from "@/features/push/recipients";
import { membersOf } from "@/features/team/membership";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { changeText, netChangeFor, SCHEDULE_KINDS, sinceOwnChange } from "./changes";
import { mayRingNow, UNDO_SETTLE_MS } from "./push-rules";
import type { EventRow } from "./text";

/** Mudança mais velha que isto já não é novidade: fica só no sino. */
const STALE_MS = 24 * 3_600_000;

// Literal (não parâmetro) para o Postgres casar com o índice parcial appointment_events_to_notify
const toNotify = and(isNull(appointmentEvents.notifiedAt), sql`${appointmentEvents.authorKind} in ('staff', 'ai')`);

/** Quem mexe pela agenda da pessoa: a equipe e a Agenda automática. */
const byTeam = (r: EventRow | undefined) => r?.authorKind === "staff" || r?.authorKind === "ai";

/** `awaiting`: espera o ok da pessoa. `holding`: reserva esperando o sinal (se não vier, o sistema libera). */
type Pending = { clientName: string; awaiting: boolean; holding: boolean; rows: EventRow[] };

/** Trava e devolve, por horário, todas as linhas sem aviso dos horários em que a equipe mexeu. */
async function lockPending(tx: Tx): Promise<Pending[]> {
  const touched = tx.select({ id: appointmentEvents.appointmentId }).from(appointmentEvents).where(toNotify);
  const found = await tx
    .select({ event: getTableColumns(appointmentEvents), clientName: clients.name, awaiting: appointments.awaitingOwner, hold: appointments.publicHoldUntil })
    .from(appointmentEvents)
    .innerJoin(appointments, eq(appointments.id, appointmentEvents.appointmentId))
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(and(isNull(appointmentEvents.notifiedAt), inArray(appointmentEvents.appointmentId, touched)))
    .orderBy(asc(appointmentEvents.id))
    .for("update", { of: appointmentEvents, skipLocked: true });

  const groups = new Map<string, Pending>();
  for (const { event, clientName, awaiting, hold } of found) {
    const group = groups.get(event.appointmentId) ?? { clientName, awaiting, holding: hold !== null, rows: [] };
    group.rows.push(event);
    groups.set(event.appointmentId, group);
  }
  return [...groups.values()];
}

/** As linhas de agenda a partir da primeira da equipe: o que veio antes (link, sistema) já teve aviso próprio. */
function teamChanges(rows: readonly EventRow[]): readonly EventRow[] {
  const schedule = rows.filter((r) => (SCHEDULE_KINDS as readonly string[]).includes(r.kind));
  const start = schedule.findIndex(byTeam);
  return start < 0 ? [] : schedule.slice(start);
}

type Verdict = "wait" | "silent" | "ring";

/** `changes`: saída de `teamChanges` para o horário. */
function verdictFor(changes: readonly EventRow[], now: Date): Verdict {
  const first = changes[0];
  const last = changes.at(-1);
  // Se quem mexeu por último não foi a equipe, o caminho dessa pessoa já avisou
  if (!first || !last || !byTeam(last)) return "silent";
  if (now.getTime() - last.createdAt.getTime() < UNDO_SETTLE_MS) return "wait";
  if (last.toStartsAt <= now || now.getTime() - last.createdAt.getTime() > STALE_MS) return "silent";
  // Horário que já passou (de onde saiu) não tem pressa nenhuma
  const starts = [first.fromStartsAt, last.toStartsAt].filter((d): d is Date => d !== null && d > now);
  return mayRingNow(now, starts) ? "ring" : "wait";
}

/** `eventId`: a última linha do horário que o aviso conta. */
type Notice = { payload: PushPayload; eventId: number };

/**
 * O aviso de um horário para cada login que tem novidade nele. Profissional desativada não recebe: o vínculo e o
 * aparelho dela continuam gravados.
 */
function noticesFor(
  { clientName, awaiting, changes }: { clientName: string; awaiting: boolean; changes: readonly EventRow[] },
  members: readonly Member[],
  names: ReadonlyMap<string, string>,
  inactive: ReadonlySet<string>,
): [userId: string, notice: Notice][] {
  return members.flatMap((member) => {
    const { userId, role, professionalId } = member;
    if (role === "reception" || !professionalId || inactive.has(professionalId)) return [];
    // Parte do que a pessoa já sabe; se a última mudança é dela, não sobra nada para avisar
    const net = netChangeFor(professionalId, sinceOwnChange(userId, changes));
    if (!net) return [];
    const text = changeText(net, firstName(clientName), names);
    const payload =
      awaiting && net.last.authorKind === "ai"
        ? { ...text, title: `${firstName(clientName)} quer um horário`, url: "/pendencias" }
        : { ...text, url: agendaChangeUrl(net) };
    return [[userId, { payload, eventId: net.last.id }]];
  });
}

/** Várias mudanças para a mesma pessoa viram um aviso só, para não encher a tela. */
const bundle = (notices: readonly Notice[]): PushPayload => ({
  ...(notices.length === 1
    ? notices[0]!.payload
    : { title: `${notices.length} mudanças na sua agenda`, body: "Toque para ver no sino.", url: "/agenda" }),
  // Tag única: com a mesma, o celular troca o aviso anterior sem tocar (o sw.js não usa renotify)
  tag: `agenda-mudou-${Math.max(...notices.map((n) => n.eventId))}`,
});

/**
 * Marca como tratado o que já pode ser e devolve os avisos de cada pessoa. A marca é gravada antes do envio de
 * propósito: melhor perder um push (a mudança fica no sino) do que repetir.
 */
async function claimNotices(tx: Tx, members: readonly Member[], now: Date): Promise<Map<string, Notice[]>> {
  const pros = await tx
    .select({ id: professionals.id, name: professionals.displayName, active: professionals.active })
    .from(professionals);
  // Os nomes incluem as desativadas: "passou para Fulana" ainda precisa do nome
  const names = new Map(pros.map((p) => [p.id, p.name]));
  const inactive = new Set(pros.filter((p) => !p.active).map((p) => p.id));
  const perUser = new Map<string, Notice[]>();
  const done: number[] = [];
  for (const { clientName, awaiting, holding, rows } of await lockPending(tx)) {
    const changes = teamChanges(rows);
    // Reserva da IA esperando o sinal: só é novidade quando o pagamento chega
    const verdict = holding && changes.at(-1)?.authorKind === "ai" ? "wait" : verdictFor(changes, now);
    if (verdict === "wait") continue;
    done.push(...rows.map((r) => r.id));
    if (verdict === "silent") continue;
    for (const [userId, notice] of noticesFor({ clientName, awaiting, changes }, members, names, inactive)) {
      perUser.set(userId, [...(perUser.get(userId) ?? []), notice]);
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
      for (const [userId, notices] of perUser) {
        // Os avisos já estão marcados: a falha de uma pessoa não pode tirar o das outras
        try {
          const r = await withTenant(id, (tx) => sendToAll(tx, push, bundle(notices), new Set([userId])));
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
