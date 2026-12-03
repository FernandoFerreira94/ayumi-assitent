import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { appointments, googleEventLinks, professionals } from "@/db/schema";
import { getFeatures } from "@/features/salon/features";
import { GoogleAuthError, type CalendarPort } from "./calendar";
import { eventFor, syncSource, type SyncResult } from "./sync";

/** Conta Google que recebe o evento de um atendimento. */
export type CalendarTarget = { userId: string; professionalId: string };

/**
 * Login com Google ligado à profissional (o mesmo critério de `professionalGoogleAccountRaw`: o login dela; a dona
 * sem profissional ligada vale pela padrão do salão). `memberships`/`account` só o dono do banco lê.
 */
async function googleUserOf(professionalId: string): Promise<string | null> {
  const rows = await getDb().execute<{ user_id: string }>(sql`
    select m.user_id from account a join memberships m on m.user_id = a."userId"
    where a."providerId" = 'google' and (
      m.professional_id = ${professionalId}
      or (m.professional_id is null and m.role = 'owner' and ${professionalId}::uuid = first_professional_of(m.tenant_id))
    )
    order by (m.professional_id is not null) desc
    limit 1`);
  return rows[0]?.user_id ?? null;
}

/** A dona do salão com Google ligado e a profissional dela (a padrão, se não tem uma ligada). */
async function ownerTarget(tenantId: string): Promise<CalendarTarget | null> {
  const rows = await getDb().execute<{ user_id: string; professional_id: string }>(sql`
    select m.user_id, coalesce(m.professional_id, first_professional_of(m.tenant_id)) as professional_id
    from memberships m join account a on a."userId" = m.user_id and a."providerId" = 'google'
    where m.tenant_id = ${tenantId} and m.role = 'owner'
    order by (m.professional_id is not null) desc, m.user_id
    limit 1`);
  const r = rows[0];
  return r?.professional_id ? { userId: r.user_id, professionalId: r.professional_id } : null;
}

type Plan = { primary: CalendarTarget | null; owner: CalendarTarget | null; professionalName: string };

async function planOf(tx: Tx, appointmentId: string): Promise<Plan | null> {
  const [a] = await tx
    .select({
      tenantId: appointments.tenantId,
      professionalId: appointments.professionalId,
      name: professionals.displayName,
    })
    .from(appointments)
    .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(eq(appointments.id, appointmentId));
  if (!a) return null;
  const userId = await googleUserOf(a.professionalId);
  const primary = userId ? { userId, professionalId: a.professionalId } : null;
  const owner = (await getFeatures(tx)).ownerCalendarAll ? await ownerTarget(a.tenantId) : null;
  // A mesma conta não recebe duas vezes (atendimento da própria dona)
  return { primary, owner: owner && owner.userId !== primary?.userId ? owner : null, professionalName: a.name };
}

/**
 * Contas Google que recebem o evento do atendimento: a da profissional dele e, com o calendário do salão ligado
 * (`ownerCalendarAll`), a da dona, sem repetir a mesma conta. A da profissional vem primeiro.
 */
export async function salonCalendarTargets(tx: Tx, appointmentId: string): Promise<CalendarTarget[]> {
  const plan = await planOf(tx, appointmentId);
  return plan ? [plan.primary, plan.owner].filter((t): t is CalendarTarget => !!t) : [];
}

const failure = (e: unknown): SyncResult => (e instanceof GoogleAuthError ? "auth" : "failed");

/**
 * Espelha o atendimento em cada conta do calendário do salão. O evento da profissional fica em
 * `appointments.google_event_id` (como sempre) e cada conta que tem o evento fica em `google_event_links`.
 * - conta que não deve mais ter o evento (trocou de profissional, cancelou, desligou o recurso): apaga lá
 * - conta que deve: atualiza ou cria. Na cópia da dona o título começa com o nome da profissional e a cliente não
 *   é convidada (o convite vai só pelo evento da profissional).
 * A conta de cada evento vem só de `google_event_links` (a 0081 registrou os antigos e o caminho de uma pessoa
 * registra os novos): `google_event_id` sem vínculo não é atribuído a ninguém por palpite.
 * Cada conta é tratada à parte: erro numa não impede a outra. O resultado é o da conta da profissional.
 */
export async function syncSalonAppointment(
  tx: Tx,
  appointmentId: string,
  portFor: (userId: string) => Promise<CalendarPort | null>,
): Promise<SyncResult> {
  const src = await syncSource(tx, appointmentId);
  const plan = src && (await planOf(tx, appointmentId));
  if (!src || !plan) return "skipped";

  // null = a conta não tem Google; erro (token, rede) sobe para quem chamou tratar sem perder o vínculo
  const ports = new Map<string, Promise<CalendarPort | null>>();
  const port = (userId: string) => {
    if (!ports.has(userId)) {
      const p = portFor(userId);
      p.catch(() => {}); // tratado em cada uso; evita rejeição sem dono
      ports.set(userId, p);
    }
    return ports.get(userId)!;
  };
  const known = new Map(
    (
      await tx
        .select({ userId: googleEventLinks.accountUserId, eventId: googleEventLinks.eventId })
        .from(googleEventLinks)
        .where(eq(googleEventLinks.appointmentId, appointmentId))
    ).map((l) => [l.userId, l.eventId]),
  );
  let primaryEvent = src.eventId;

  const link = async (userId: string, eventId: string) => {
    await tx
      .insert(googleEventLinks)
      .values({ appointmentId, accountUserId: userId, eventId })
      .onConflictDoUpdate({
        target: [googleEventLinks.appointmentId, googleEventLinks.accountUserId],
        set: { eventId },
      });
  };
  const unlink = async (userId: string, eventId: string) => {
    await tx
      .delete(googleEventLinks)
      .where(and(eq(googleEventLinks.appointmentId, appointmentId), eq(googleEventLinks.accountUserId, userId)));
    if (primaryEvent === eventId) {
      primaryEvent = null;
      await tx.update(appointments).set({ googleEventId: null }).where(eq(appointments.id, appointmentId));
    }
  };

  const wanted = src.status === "cancelled" ? [] : [plan.primary, plan.owner].filter((t): t is CalendarTarget => !!t);
  let result: SyncResult = plan.primary ? "synced" : "skipped";
  const fail = (userId: string, e: unknown) => {
    console.error("google_event_failed", { appointmentId, error: e instanceof Error ? e.message : String(e) });
    if (userId === plan.primary?.userId) result = failure(e);
  };

  // 1) Sai de quem não deve mais ter o evento. Sem Google nessa conta ou com erro: o vínculo fica (o evento
  // continua lá, e o vínculo impede que a importação o traga de volta como bloqueio); tenta de novo depois.
  for (const [userId, eventId] of known) {
    if (wanted.some((w) => w.userId === userId)) continue;
    try {
      const p = await port(userId);
      if (!p) continue;
      await p.deleteEvent(eventId);
      await unlink(userId, eventId);
    } catch (e) {
      fail(userId, e);
    }
  }

  // 2) Atualiza ou cria em quem deve ter
  const base = eventFor(src);
  for (const target of wanted) {
    const isPrimary = target.userId === plan.primary?.userId;
    const event = isPrimary
      ? base
      : { ...base, summary: `${plan.professionalName} · ${base.summary}`, attendeeEmail: undefined };
    try {
      const p = await port(target.userId);
      if (!p) {
        if (isPrimary) result = "skipped";
        continue;
      }
      const eventId = known.get(target.userId);
      if (eventId) {
        await p.updateEvent(eventId, event);
      } else {
        const id = await p.createEvent(event);
        await link(target.userId, id);
        if (isPrimary) {
          primaryEvent = id;
          await tx.update(appointments).set({ googleEventId: id }).where(eq(appointments.id, appointmentId));
        }
      }
    } catch (e) {
      fail(target.userId, e);
    }
  }
  return result;
}
