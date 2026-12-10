import "server-only";
import { and, count, desc, eq, gt, inArray, asc } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointments, services } from "@/db/schema";
import { formatTime, todayStr } from "@/lib/dates";
import { deviceIdentity } from "./identity";
import { matchClients } from "./otp";
import { tenantBySlug } from "./public";

export type ClientHome = {
  firstName: string;
  next: { date: string; time: string; service: string } | null;
  visits: { date: string; service: string; serviceId: string | null; priceCents: number }[];
  total: number;
};

const LIVE = ["pending_confirmation", "confirmed", "reschedule_requested"] as const;

/**
 * Início da cliente que voltou: próximo horário e as últimas visitas (2 por padrão; `visitsLimit` para a folha "Ver todas"). Só funciona com o aparelho lembrado (token cru do cookie):
 * o telefone digitado sozinho nunca abre histórico. Aparelho inválido ou cliente sem ficha → null. Nunca devolve id de agendamento.
 */
export async function loadClientHome(
  slug: string,
  token: string,
  now: Date,
  opts: { visitsLimit?: number } = {},
): Promise<ClientHome | null> {
  const t = await tenantBySlug(slug);
  if (!t) return null;
  return withTenant(t.id, async (tx) => {
    const dev = await deviceIdentity(tx, t.id, token, now);
    if (!dev) return null;
    const { client } = await matchClients(tx, dev.phone);
    if (!client) return null;
    const mine = eq(appointments.clientId, client.id);
    const [next] = await tx
      .select({ startsAt: appointments.startsAt, service: services.name })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(and(mine, gt(appointments.startsAt, now), inArray(appointments.status, [...LIVE])))
      .orderBy(asc(appointments.startsAt))
      .limit(1);
    const done = and(mine, eq(appointments.status, "done"));
    const visits = await tx
      .select({ startsAt: appointments.startsAt, service: services.name, serviceId: appointments.serviceId, priceCents: appointments.priceCents })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(done)
      .orderBy(desc(appointments.startsAt))
      .limit(opts.visitsLimit ?? 2);
    const [{ n }] = await tx.select({ n: count() }).from(appointments).where(done);
    return {
      firstName: client.name.trim().split(/\s+/)[0] ?? client.name,
      next: next ? { date: todayStr(next.startsAt), time: formatTime(next.startsAt), service: next.service } : null,
      visits: visits.map((v) => ({ date: todayStr(v.startsAt), service: v.service, serviceId: v.serviceId, priceCents: v.priceCents })),
      total: n,
    };
  });
}
