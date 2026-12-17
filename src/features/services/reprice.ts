import { and, eq, gt, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentServices, appointments, clients, services } from "@/db/schema";
import { paidCentsSql } from "@/features/wallet/core";
import { formatTime } from "@/lib/dates";

const ACTIVE = ["pending_confirmation", "confirmed", "reschedule_requested"] as const;

/**
 * O horário já marcado pode ganhar o preço novo do serviço? Só se é futuro, está ativo e nada mexe no valor:
 * nada pago, sem pacote, promoção, presente, desconto nem sinal pedido.
 */
export function repriceEligible(
  a: {
    status: string;
    startsAt: Date;
    paidCents: number;
    clientPackageId: string | null;
    promotionId: string | null;
    birthdayGiftId: string | null;
    discountCents: number;
    depositRequestedCents: number | null;
  },
  now: Date,
): boolean {
  return (
    a.startsAt.getTime() > now.getTime() &&
    (ACTIVE as readonly string[]).includes(a.status) &&
    a.paidCents === 0 &&
    !a.clientPackageId &&
    !a.promotionId &&
    !a.birthdayGiftId &&
    a.discountCents === 0 &&
    !a.depositRequestedCents
  );
}

const reais = (cents: number) =>
  cents % 100 === 0
    ? `R$ ${cents / 100}`
    : `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Variáveis do aviso de preço novo (as mesmas do modelo `preco_alterado` da Meta). */
export function repriceVars(p: { firstName: string; service: string; startsAt: Date; priceCents: number }) {
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(
    p.startsAt,
  );
  const time = formatTime(p.startsAt);
  const hora = time.endsWith(":00") ? `${Number(time.slice(0, 2))}h` : `${Number(time.slice(0, 2))}h${time.slice(3)}`;
  return { nome: p.firstName, servico: p.service, data, hora, valor: reais(p.priceCents) };
}

/** Aviso ao cliente de que o valor do horário mudou. */
export function repriceText(p: Parameters<typeof repriceVars>[0]): string {
  const v = repriceVars(p);
  return `Oi, ${v.nome}! O valor de ${v.servico} no seu horário de ${v.data} às ${v.hora} passou a ser ${v.valor}. Qualquer dúvida, é só falar 💜`;
}

export type RepriceRow = {
  id: string;
  clientId: string;
  clientName: string;
  phone: string | null;
  startsAt: Date;
  optedOut: boolean;
  eligible: boolean;
};

/** Horários futuros e ativos que têm o serviço, já marcados como elegíveis ou não (`ids` limita a lista). */
export async function repriceCandidates(tx: Tx, serviceId: string, now: Date, ids?: string[]): Promise<RepriceRow[]> {
  const rows = await tx
    .select({
      id: appointments.id,
      clientId: clients.id,
      clientName: clients.name,
      phone: clients.phoneE164,
      optedOut: sql<boolean>`${clients.optedOutAt} is not null`,
      status: appointments.status,
      startsAt: appointments.startsAt,
      paidCents: paidCentsSql,
      clientPackageId: appointments.clientPackageId,
      promotionId: appointments.promotionId,
      birthdayGiftId: appointments.birthdayGiftId,
      discountCents: appointments.discountCents,
      depositRequestedCents: appointments.depositRequestedCents,
      // Quem tem preço próprio no serviço não recebe o preço dele.
      ownPrice: sql<boolean>`exists (select 1 from service_professionals p where p.service_id = ${serviceId} and p.professional_id = ${appointments.professionalId} and p.price_cents is not null)`,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(
      and(
        gt(appointments.startsAt, now),
        inArray(appointments.status, [...ACTIVE]),
        sql`exists (select 1 from appointment_services x where x.appointment_id = ${appointments.id} and x.service_id = ${serviceId})`,
        ids ? inArray(appointments.id, ids) : undefined,
      ),
    )
    .orderBy(appointments.startsAt);
  return rows.map((r) => ({
    id: r.id,
    clientId: r.clientId,
    clientName: r.clientName,
    phone: r.phone,
    startsAt: r.startsAt,
    optedOut: r.optedOut,
    eligible: !r.ownPrice && repriceEligible(r, now),
  }));
}

/** O que a folha mostra depois de salvar o preço: quem pode ganhar o valor novo e quantos ficam como estão. */
export async function repricePreview(tx: Tx, serviceId: string, now: Date) {
  const all = await repriceCandidates(tx, serviceId, now);
  const eligible = all.filter((r) => r.eligible).map((r) => ({ id: r.id, clientName: r.clientName, startsAt: r.startsAt }));
  return { eligible, kept: all.length - eligible.length };
}

/** Aplica o preço atual do serviço nos `ids` que ainda passam na regra; refaz o total (serviços + extra). */
export async function applyReprice(tx: Tx, serviceId: string, ids: string[], now: Date) {
  const [svc] = await tx.select({ name: services.name, priceCents: services.priceCents }).from(services).where(eq(services.id, serviceId));
  if (!svc) return null;
  const rows = await repriceCandidates(tx, serviceId, now, ids);
  const ok = rows.filter((r) => r.eligible);
  for (const r of ok) {
    await tx
      .update(appointmentServices)
      .set({ priceCents: svc.priceCents })
      .where(and(eq(appointmentServices.appointmentId, r.id), eq(appointmentServices.serviceId, serviceId)));
    await tx
      .update(appointments)
      .set({
        priceCents: sql`coalesce((select sum(x.price_cents) from appointment_services x where x.appointment_id = ${r.id}), 0) + ${appointments.extraCents}`,
      })
      .where(eq(appointments.id, r.id));
  }
  return { service: svc, changed: ok, kept: ids.length - ok.length };
}
