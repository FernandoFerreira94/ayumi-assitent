import { and, asc, eq, isNull, lt, gte, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, services } from "@/db/schema";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { sessionUseSql } from "@/features/wallet/packages";
import { serviceLabel } from "./core";

/** Linha de atendimento com cliente, serviço e pagamento (usada também pela lista de /agendamentos). */
export const appointmentRows = (tx: Tx) =>
  tx
    .select({
      id: appointments.id,
      professionalId: appointments.professionalId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      priceCents: appointments.priceCents,
      status: appointments.status,
      cancelAskedAt: appointments.cancelAskedAt,
      /** Marcado ou pedido pela Agenda automática: selo "Pela IA" */
      byAi: sql<boolean>`(${appointments.bookedVia} is not distinct from 'ai' or ${appointments.aiRequestAt} is not null)`,
      clientId: clients.id,
      clientName: clients.name,
      clientPhone: clients.phoneE164,
      clientOptedOut: sql<boolean>`${clients.optedOutAt} is not null`,
      serviceId: services.id,
      serviceName: serviceLabel,
      paidAt: appointments.paidAt,
      paymentMethod: appointments.paymentMethod,
      paidCents: paidCentsSql,
      owedCents: owedCentsSql,
      depositRequestedCents: appointments.depositRequestedCents,
      session: sessionUseSql(appointments.id, appointments.clientPackageId, appointments.startsAt),
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId));

export type Pendencias = {
  /** Já passaram e ainda estão como pendente/confirmado: falta concluir ou marcar falta. */
  toClose: Awaited<ReturnType<ReturnType<typeof appointmentRows>["orderBy"]>>;
  /** Aguardando a cliente confirmar (hoje em diante). */
  toConfirm: Awaited<ReturnType<ReturnType<typeof appointmentRows>["orderBy"]>>;
  /** Futuros que não chegaram ao Google Agenda (só das profissionais com Google conectado). */
  unsynced: Awaited<ReturnType<ReturnType<typeof appointmentRows>["orderBy"]>>;
  /** A cliente respondeu "3" ao lembrete: a dona precisa combinar outro horário. */
  toReschedule: Awaited<ReturnType<ReturnType<typeof appointmentRows>["orderBy"]>>;
};

/**
 * `googleProfessionalIds`: profissionais do salão com Google conectado; só os atendimentos delas entram em
 * "unsynced" (quem não tem Google não tem o que sincronizar). Vazio = nenhuma conectada.
 * `professionalId` (login de profissional, `ownAgendaId`): só os atendimentos dela. Sem ele: o salão todo.
 */
export async function listPendencias(
  tx: Tx,
  now: Date,
  googleProfessionalIds: string[],
  professionalId?: string,
): Promise<Pendencias> {
  const own = professionalId ? eq(appointments.professionalId, professionalId) : undefined;
  const open = and(inArray(appointments.status, ["pending_confirmation", "confirmed", "reschedule_requested"]), own);
  const [toClose, toConfirm, unsynced, toReschedule] = await Promise.all([
    appointmentRows(tx)
      .where(and(open, lt(appointments.endsAt, now)))
      .orderBy(asc(appointments.startsAt)),
    appointmentRows(tx)
      .where(and(eq(appointments.status, "pending_confirmation"), gte(appointments.endsAt, now), own))
      .orderBy(asc(appointments.startsAt)),
    googleProfessionalIds.length
      ? appointmentRows(tx)
          .where(
            and(
              open,
              gte(appointments.endsAt, now),
              isNull(appointments.googleEventId),
              inArray(appointments.professionalId, googleProfessionalIds),
            ),
          )
          .orderBy(asc(appointments.startsAt))
      : Promise.resolve([]),
    appointmentRows(tx)
      .where(and(eq(appointments.status, "reschedule_requested"), gte(appointments.endsAt, now), own))
      .orderBy(asc(appointments.startsAt)),
  ]);
  return { toClose, toConfirm, unsynced, toReschedule };
}

export const countPendencias = (p: Pendencias) =>
  p.toClose.length + p.toConfirm.length + p.unsynced.length + p.toReschedule.length;
