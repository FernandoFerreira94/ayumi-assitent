import "server-only";
import { and, asc, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { appointmentServices, appointments, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { listBookable } from "@/features/services/core";
import { bookableFor } from "@/features/services/team-core";
import { getWalletSettings, paidCentsSql, sessionCoverOf } from "@/features/wallet/core";
import { cancelOutcome, type WalletPolicy } from "@/features/wallet/rules";
import { formatTime, todayStr } from "@/lib/dates";
import { clientActions, type ChangeFacts, type ClientActions } from "./change-rules";
import { deviceIdentity } from "./identity";
import { loadPublicTeam } from "./offers";
import type { PixCharge } from "./pay-rules";
import { appointmentPayWay, pixChargeFor } from "./pay-way";
import { matchClients } from "./otp";
import { tenantBySlug } from "./public";

export type NextAppointment = {
  date: string;
  time: string;
  service: string;
  /** Com quem é; null quando o estabelecimento é de uma pessoa só */
  professional: string | null;
  durationMin: number;
  priceCents: number;
  state: "confirmed" | "pending" | "awaiting" | "paying" | "asked_reschedule" | "asked_cancel";
  asked: { date: string; time: string | null } | null;
  actions: ClientActions;
  /** Centavos que ficariam com o salão se cancelasse agora; 0 = sem aviso */
  depositAtRisk: number;
  /** Reserva esperando o Pix próprio, dentro do prazo: o código do que falta, para pagar de novo */
  pix: PixCharge | null;
};

export type ClientHome = {
  firstName: string;
  next: NextAppointment | null;
  /** Endereço completo: só aqui, para quem está identificado */
  address: string | null;
  visits: { date: string; service: string; serviceId: string | null; priceCents: number }[];
  total: number;
};

const LIVE = ["pending_confirmation", "confirmed", "reschedule_requested"] as const;

/** Próximo horário como o servidor o vê (com ids): nunca vai para o navegador. */
export type NextRow = {
  id: string;
  professionalId: string;
  serviceId: string;
  startsAt: Date;
  endsAt: Date;
  bufferMin: number;
  service: string;
  priceCents: number;
  status: (typeof LIVE)[number];
  linkRequestAt: Date | null;
  prefDate: string | null;
  prefTime: string | null;
  cancelAskedAt: Date | null;
  /** Quanto a sessão do pacote cobre: está em `facts.paidCents`, mas não é dinheiro */
  coverCents: number;
  /** Reserva do link esperando pagamento e o pedido: só o servidor usa */
  holdUntil: Date | null;
  depositRequestedCents: number | null;
  facts: ChangeFacts;
};

/**
 * Serviços para os quais o horário pode ser trocado pelo link: visíveis, sem sinal, que quem atende faz pelo mesmo
 * preço e tempo do catálogo. Assim a troca não muda o que foi combinado. Serve à tela e à gravação.
 */
export async function swapCandidates(tx: Tx, row: Pick<NextRow, "professionalId" | "serviceId">) {
  const catalog = await listBookable(tx);
  const base = new Map(catalog.map((s) => [s.id, s]));
  return (await bookableFor(tx, row.professionalId, catalog)).filter(
    (s) =>
      s.id !== row.serviceId &&
      s.publicVisible &&
      !s.depositRequired &&
      s.priceCents === base.get(s.id)?.priceCents &&
      s.durationMin === base.get(s.id)?.durationMin,
  );
}

/** Próximo horário vivo do cliente, com os fatos que decidem o que ele pode mudar. Fonte única da tela e da gravação. */
export async function findUpcoming(tx: Tx, tenantId: string, clientId: string, now: Date, limit = 5): Promise<NextRow[]> {
  const rows = await tx
    .select({
      id: appointments.id,
      professionalId: appointments.professionalId,
      serviceId: appointments.serviceId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      bufferMin: appointments.bufferMin,
      service: serviceLabel,
      priceCents: appointments.priceCents,
      status: appointments.status,
      linkRequestAt: appointments.linkRequestAt,
      prefDate: appointments.reschedulePrefDate,
      prefTime: appointments.reschedulePrefTime,
      cancelAskedAt: appointments.cancelAskedAt,
      awaitingOwner: appointments.awaitingOwner,
      holdUntil: appointments.publicHoldUntil,
      paidCents: paidCentsSql,
      coverCents: sql<number>`${sessionCoverOf(sql`${appointments.id}`)}`.mapWith(Number),
      depositRequestedCents: appointments.depositRequestedCents,
      clientPackageId: appointments.clientPackageId,
      discountCents: appointments.discountCents,
      extraCents: appointments.extraCents,
      promotionId: appointments.promotionId,
      birthdayGiftId: appointments.birthdayGiftId,
      serviceCount: sql<number>`(select count(*) from ${appointmentServices} where ${appointmentServices.appointmentId} = ${appointments.id})`.mapWith(
        Number,
      ),
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(and(eq(appointments.clientId, clientId), gt(appointments.startsAt, now), inArray(appointments.status, [...LIVE])))
    .orderBy(asc(appointments.startsAt))
    .limit(limit);
  if (!rows.length) return [];
  const [salon] = await tx
    .select({ noticeHours: tenants.cancelNoticeHours, needsOk: tenants.publicNeedsOk, phone: tenants.businessPhone })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const list: NextRow[] = [];
  for (const row of rows) list.push(await toRow(tx, row, salon));
  return list;
}

/** O primeiro da fila: o que o link mostra e muda. */
export async function findNext(tx: Tx, tenantId: string, clientId: string, now: Date): Promise<NextRow | null> {
  return (await findUpcoming(tx, tenantId, clientId, now, 1))[0] ?? null;
}

type Salon = { noticeHours: number; needsOk: boolean; phone: string | null };
type RawRow = Omit<NextRow, "holdUntil" | "depositRequestedCents" | "facts" | "status"> & {
  status: string;
  awaitingOwner: boolean;
  holdUntil: Date | null;
  paidCents: number;
  depositRequestedCents: number | null;
  clientPackageId: string | null;
  discountCents: number;
  extraCents: number;
  promotionId: string | null;
  birthdayGiftId: string | null;
  serviceCount: number;
};

async function toRow(tx: Tx, row: RawRow, salon: Salon): Promise<NextRow> {
const {
    awaitingOwner,
    holdUntil,
    paidCents,
    depositRequestedCents,
    clientPackageId,
    discountCents,
    extraCents,
    promotionId,
    birthdayGiftId,
    serviceCount,
    ...next
  } = row;
  const status = next.status as NextRow["status"];
  return {
      ...next,
    status,
    holdUntil,
    depositRequestedCents,
    facts: {
      status,
      awaitingOwner,
      // vencida ou não, só o worker libera a reserva: até lá o horário não é do cliente para mexer
      onHold: holdUntil !== null,
      // `cancelAskedAt` sozinho é só a pergunta "cancelar ou remarcar?"; pedido é quando o status também mudou
      cancelAsked: status === "reschedule_requested" && next.cancelAskedAt !== null,
      startsAt: next.startsAt,
      noticeHours: salon.noticeHours,
      needsOk: salon.needsOk,
      paidCents,
      depositRequested: !!depositRequestedCents,
      packaged: clientPackageId !== null,
      serviceCount,
      adjusted: discountCents > 0 || extraCents > 0 || promotionId !== null || birthdayGiftId !== null,
      otherServices: (await swapCandidates(tx, next)).length,
      hasPhone: !!salon.phone,
    },
  };
}

function stateOf({ facts }: NextRow): NextAppointment["state"] {
  if (facts.awaitingOwner) return "awaiting";
  if (facts.onHold) return "paying";
  if (facts.cancelAsked) return "asked_cancel";
  if (facts.status === "reschedule_requested") return "asked_reschedule";
  return facts.status === "confirmed" ? "confirmed" : "pending";
}

/** A mesma conta do cancelamento de verdade (`settleStatusChange`), sem gravar: sobre o que é dinheiro, fora o pacote. */
const depositAtRisk = (row: NextRow, policy: WalletPolicy, now: Date) =>
  cancelOutcome({
    policy,
    status: "cancelled",
    startsAt: row.startsAt,
    at: now,
    totalCents: Math.max(0, row.priceCents - row.coverCents),
    paidCents: row.facts.paidCents - row.coverCents,
  }).retained;

/** O que do horário vai para o navegador: nenhum id e nenhum dos fatos usados nas regras. */
function toNextAppointment(
  row: NextRow,
  professional: string | null,
  policy: WalletPolicy,
  now: Date,
  pix: PixCharge | null,
): NextAppointment {
  const state = stateOf(row);
  return {
    date: todayStr(row.startsAt),
    time: formatTime(row.startsAt),
    service: row.service,
    professional,
    durationMin: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
    priceCents: row.priceCents,
    state,
    asked: state === "asked_reschedule" && row.prefDate ? { date: row.prefDate, time: row.prefTime } : null,
    actions: clientActions(row.facts, now),
    depositAtRisk: depositAtRisk(row, policy, now),
    pix,
  };
}

/** Só na reserva por Pix ainda no prazo; a do Mercado Pago se paga pelo link da cobrança. */
async function pendingPix(tx: Tx, tenantId: string, row: NextRow, now: Date): Promise<PixCharge | null> {
  if (stateOf(row) !== "paying" || !row.holdUntil || row.holdUntil <= now) return null;
  const { way, receiver } = await appointmentPayWay(tx, tenantId, row.professionalId);
  if (way !== "pix") return null;
  return pixChargeFor(receiver, (row.depositRequestedCents ?? 0) - row.facts.paidCents, row.holdUntil);
}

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
    const next = await findNext(tx, t.id, client.id, now);
    const team = next ? await loadPublicTeam(tx) : null;
    const professional = team?.pros.find((p) => p.id === next?.professionalId)?.name ?? null;
    const done = and(eq(appointments.clientId, client.id), eq(appointments.status, "done"));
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
      next: next
        ? toNextAppointment(next, professional, await getWalletSettings(tx), now, await pendingPix(tx, t.id, next, now))
        : null,
      address: t.address || null,
      visits: visits.map((v) => ({ date: todayStr(v.startsAt), service: v.service, serviceId: v.serviceId, priceCents: v.priceCents })),
      total: n,
    };
  });
}
