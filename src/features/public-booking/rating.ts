import "server-only";
import { and, desc, eq, gte } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { appointmentRatings, appointments, services } from "@/db/schema";
import { todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { glassForVisitors } from "@/features/glass/flag";
import { deviceIdentity } from "./identity";
import { matchClients } from "./otp";
import { tenantBySlug } from "./public";

/** Até quantos dias depois da visita o link pergunta a nota. */
const RATING_DAYS = 30;

/** O que a tela mostra ao pedir a nota; sem id de agendamento. */
export type RatingAsk = { date: string; service: string };

/** Última visita concluída de quem usa este aparelho, se ainda está no prazo, com a nota que já tiver. */
async function lastVisit(tx: Tx, tenantId: string, token: string, now: Date) {
  const device = await deviceIdentity(tx, tenantId, token, now);
  const client = device && (await matchClients(tx, device.phone)).client;
  if (!client) return null;
  const [visit] = await tx
    .select({ id: appointments.id, startsAt: appointments.startsAt, service: services.name, stars: appointmentRatings.stars })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(appointmentRatings, eq(appointmentRatings.appointmentId, appointments.id))
    .where(
      and(
        eq(appointments.clientId, client.id),
        eq(appointments.status, "done"),
        gte(appointments.startsAt, new Date(now.getTime() - RATING_DAYS * 86_400_000)),
      ),
    )
    .orderBy(desc(appointments.startsAt))
    .limit(1);
  return visit ?? null;
}

/** A visita que falta avaliar, ou null: sem visita no prazo, já avaliada ou aparelho não reconhecido. */
export async function pendingRating(slug: string, token: string, now: Date): Promise<RatingAsk | null> {
  const t = await tenantBySlug(slug);
  if (!t) return null;
  const visit = await withTenant(t.id, (tx) => lastVisit(tx, t.id, token, now));
  return visit && visit.stars === null ? { date: todayStr(visit.startsAt), service: visit.service } : null;
}

/**
 * Grava (ou troca) a nota da última visita. `date` é o dia que a pessoa viu: se outra visita foi concluída nesse meio
 * tempo, recusa, para a nota não cair no atendimento errado.
 */
export async function rateVisit(
  slug: string,
  token: string,
  { date, stars }: { date: string; stars: number },
  now: Date,
): Promise<ActionResult> {
  const t = await tenantBySlug(slug);
  if (!t || !glassForVisitors()) return fail("NOT_FOUND");
  return withTenant(t.id, async (tx) => {
    const visit = await lastVisit(tx, t.id, token, now);
    if (!visit || todayStr(visit.startsAt) !== date) return fail("NOT_FOUND");
    await tx
      .insert(appointmentRatings)
      .values({ appointmentId: visit.id, tenantId: t.id, stars })
      .onConflictDoUpdate({ target: appointmentRatings.appointmentId, set: { stars, updatedAt: now } });
    return ok();
  });
}
