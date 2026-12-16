import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { appointments, googleEventLinks, professionals } from "@/db/schema";
import { getFeatures } from "@/features/salon/features";
import { GoogleAuthError, type CalendarPort } from "./calendar";
import { eventFor, lockAppointment, syncSource, type SyncResult } from "./sync";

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

/** Porta do Google de uma conta, já resolvida: null = sem Google; `error` = token/rede falhou (tenta depois). */
export type PortResult = { port: CalendarPort | null } | { error: unknown };

/**
 * Tudo que a sincronização precisa de fora do salão (contas Google em `memberships`/`account` e tokens), lido
 * ANTES de abrir a transação do salão: dentro dela nada pede outra conexão do pool.
 */
export type SalonAccounts = {
  /** Profissional para quem as contas foram resolvidas (se o atendimento mudou de mãos no meio, tenta depois) */
  professionalId: string;
  primary: CalendarTarget | null;
  /** A dona com Google (o recurso `ownerCalendarAll` é conferido dentro da transação) */
  owner: CalendarTarget | null;
  ports: Map<string, PortResult>;
};

/** Leitura curta (uma transação só de leitura) do que define as contas: profissional e contas já vinculadas. */
async function readTargets(tenantId: string, appointmentId: string) {
  return withTenant(tenantId, async (tx) => {
    const [a] = await tx
      .select({ professionalId: appointments.professionalId })
      .from(appointments)
      .where(eq(appointments.id, appointmentId));
    if (!a) return null;
    const linked = await tx
      .select({ userId: googleEventLinks.accountUserId })
      .from(googleEventLinks)
      .where(eq(googleEventLinks.appointmentId, appointmentId));
    return { professionalId: a.professionalId, linked: linked.map((l) => l.userId) };
  });
}

/**
 * Resolve as contas (fora de transação): a da profissional, a da dona e as que já têm o evento, cada uma com a
 * porta pronta. `portFor` devolve null só quando a conta não tem Google; erro vira `{ error }`.
 */
export async function prepareSalonAccounts(
  tenantId: string,
  professionalId: string,
  linked: readonly string[],
  portFor: (userId: string) => Promise<CalendarPort | null>,
): Promise<SalonAccounts> {
  const userId = await googleUserOf(professionalId);
  const primary = userId ? { userId, professionalId } : null;
  const owner = await ownerTarget(tenantId);
  const users = new Set([primary?.userId, owner?.userId, ...linked].filter((u): u is string => !!u));
  const ports = new Map<string, PortResult>();
  for (const u of users) {
    try {
      ports.set(u, { port: await portFor(u) });
    } catch (error) {
      ports.set(u, { error });
    }
  }
  return { professionalId, primary, owner, ports };
}

type Plan = { primary: CalendarTarget | null; owner: CalendarTarget | null; professionalName: string };

async function planOf(tx: Tx, appointmentId: string, acc: SalonAccounts): Promise<Plan | null> {
  const [a] = await tx
    .select({ professionalId: appointments.professionalId, name: professionals.displayName })
    .from(appointments)
    .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(eq(appointments.id, appointmentId));
  if (!a || a.professionalId !== acc.professionalId) return null;
  const owner = (await getFeatures(tx)).ownerCalendarAll ? acc.owner : null;
  // A mesma conta não recebe duas vezes (atendimento da própria dona)
  return {
    primary: acc.primary,
    owner: owner && owner.userId !== acc.primary?.userId ? owner : null,
    professionalName: a.name,
  };
}

/**
 * Contas Google que recebem o evento do atendimento: a da profissional dele e, com o calendário do salão ligado
 * (`ownerCalendarAll`), a da dona, sem repetir a mesma conta. A da profissional vem primeiro.
 */
export async function salonCalendarTargets(tenantId: string, appointmentId: string): Promise<CalendarTarget[]> {
  const read = await readTargets(tenantId, appointmentId);
  if (!read) return [];
  const acc = await prepareSalonAccounts(tenantId, read.professionalId, [], async () => null);
  const plan = await withTenant(tenantId, (tx) => planOf(tx, appointmentId, acc));
  return plan ? [plan.primary, plan.owner].filter((t): t is CalendarTarget => !!t) : [];
}

/**
 * Sincroniza no calendário do salão sem pedir conexão do pool com a transação aberta: lê o atendimento, resolve
 * contas e tokens fora de transação e só então abre a transação que fala com o Google e grava os vínculos.
 */
export async function syncSalonAppointmentSafe(
  tenantId: string,
  appointmentId: string,
  portFor: (userId: string) => Promise<CalendarPort | null>,
): Promise<SyncResult> {
  const read = await readTargets(tenantId, appointmentId);
  if (!read) return "skipped";
  const acc = await prepareSalonAccounts(tenantId, read.professionalId, read.linked, portFor);
  return withTenant(tenantId, (tx) => syncSalonAppointment(tx, appointmentId, acc));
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
export async function syncSalonAppointment(tx: Tx, appointmentId: string, acc: SalonAccounts): Promise<SyncResult> {
  // Uma sincronização por atendimento de cada vez: a outra espera e já lê os vínculos que esta gravou (sem isso,
  // as duas criavam o evento e um ficava órfão no Google, voltando depois como bloqueio)
  await lockAppointment(tx, appointmentId);
  const src = await syncSource(tx, appointmentId);
  if (!src) return "skipped";
  const plan = await planOf(tx, appointmentId, acc);
  // Mudou de profissional entre a leitura das contas e agora: a sincronização dessa troca resolve
  if (!plan) return "failed";

  // null = a conta não tem Google; erro (token, rede) é tratado em cada uso sem perder o vínculo.
  // Conta que não foi resolvida antes (vínculo novo no meio): fica para a próxima.
  const port = async (userId: string): Promise<CalendarPort | null> => {
    const r = acc.ports.get(userId);
    if (!r) throw new Error("conta não resolvida antes da transação");
    if ("error" in r) throw r.error;
    return r.port;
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
