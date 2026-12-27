import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, services, tenants } from "@/db/schema";
import { insertAppointment } from "@/features/appointments/core";
import { loadFreeSlots } from "@/features/hours/free";
import { openCharge } from "@/features/payments/charges";
import { payLinkUrl } from "@/features/payments/urls";
import { markBookedForService } from "@/features/waitlist/core";
import { appointmentPaidCents } from "@/features/wallet/core";
import { addDays, todayStr } from "@/lib/dates";
import { fail, type ActionResult, type ErrorCode } from "@/lib/errors";
import { loadAnySlots, loadPublicTeam, prosFor } from "./offers";
import { matchClients } from "./otp";
import { asksDeposit, HOLD_MINUTES, payAmount, payOptions, pixHoldUntil, type PixCharge, type PublicPay } from "./pay-rules";
import { appointmentPayWay, pixChargeFor, salonPayWay, servicePayWay } from "./pay-way";

/** O miolo do agendamento pelo link, reaproveitado pela Agenda automática. Quem chama abre a transação e trava o salão. */

export type Birthday = { day: number; month: number };

/** Lançada de dentro da transação para desfazer tudo (ticket gasto, cliente criada) e devolver o motivo. */
export class Abort extends Error {
  constructor(readonly result: ActionResult<never>) {
    super("public_booking_abort");
  }
}
export const abort = (code: ErrorCode, field?: string): never => {
  throw new Abort(fail(code, field));
};

/**
 * A cliente do telefone verificado (com e sem o nono dígito). Só cria uma nova se não existe; aí o nome é obrigatório.
 * O aniversário só entra em cliente nova ou que ainda não tem (nunca sobrescreve).
 */
export async function clientFor(
  tx: Tx,
  tenantId: string,
  phone: string,
  name: string | undefined,
  birthday: Birthday | undefined,
): Promise<{ id: string; name: string }> {
  const { client } = await matchClients(tx, phone);
  if (client) {
    if (birthday && client.birthDay == null && client.birthMonth == null)
      await tx.update(clients).set({ birthDay: birthday.day, birthMonth: birthday.month }).where(eq(clients.id, client.id));
    // Agendar pelo link é o consentimento para os avisos; a data já gravada vale
    await tx.update(clients).set({ waOptinAt: new Date() }).where(and(eq(clients.id, client.id), isNull(clients.waOptinAt)));
    return { id: client.id, name: client.name };
  }
  const clean = name?.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!clean) return abort("VALIDATION", "name");
  const [row] = await tx
    .insert(clients)
    .values({ tenantId, name: clean, phoneE164: phone, birthDay: birthday?.day ?? null, birthMonth: birthday?.month ?? null, waOptinAt: new Date() })
    .returning({ id: clients.id });
  return { id: row.id, name: clean };
}

/** Serviço que o link pode oferecer (a regra do sinal fica em quem chama: agendar usa `payOptions`, a lista de espera não aceita). */
export async function linkService(tx: Tx, serviceId: string) {
  const [svc] = await tx
    .select({
      id: services.id,
      priceCents: services.priceCents,
      durationMin: services.durationMin,
      bufferMin: services.bufferMin,
      deposit: services.depositRequired,
      assignAll: services.assignAll,
      ownerProfessionalId: services.ownerProfessionalId,
    })
    .from(services)
    .where(
      and(eq(services.id, serviceId), eq(services.active, true), eq(services.bookable, true), eq(services.publicVisible, true)),
    );
  if (!svc) return abort("NOT_FOUND", "serviceId");
  return svc;
}

/**
 * Quem atende este pedido do link, com o horário conferido na agenda dele. O escolhido que saiu ou deixou de fazer o
 * serviço é recusado: nunca cai na agenda de outro. Sem escolha numa equipe, vale a regra do "sem preferência".
 * `undefined` = estabelecimento de uma pessoa só.
 */
async function proFor(
  tx: Tx,
  svc: Awaited<ReturnType<typeof linkService>>,
  want: { professionalId?: string; date: string; time: string },
  team: Awaited<ReturnType<typeof loadPublicTeam>>,
  now: Date,
): Promise<string | undefined> {
  const { professionalId, date, time } = want;
  const pros = team ? prosFor(svc, team) : [];
  const pro = pros.find((p) => p.id === professionalId);
  if (team && !pros.length) return abort("NOT_FOUND", "serviceId");
  if (professionalId && !pro) return abort("NOT_FOUND", "serviceId");
  if (team && !pro) {
    const [day] = await loadAnySlots(tx, { from: date, days: 1, bufferMin: svc.bufferMin, now, pros });
    return day?.who[time] ?? abort("SLOT_TAKEN", "time");
  }
  const durationMin = (pro ?? svc).durationMin + svc.bufferMin;
  const free = await loadFreeSlots(tx, { from: date, days: 1, durationMin, now, professionalId: pro?.id });
  if (!free.some((d) => d.date === date && d.times.includes(time))) return abort("SLOT_TAKEN", "time");
  return pro?.id;
}

/** Vários serviços viram um só para o sinal e o horário: valor e tempo somados, o maior intervalo, sinal se algum pedir. */
export async function linkServices(tx: Tx, serviceIds: string[]) {
  const list: Awaited<ReturnType<typeof linkService>>[] = [];
  for (const id of serviceIds) list.push(await linkService(tx, id));
  const first = list[0] ?? abort("NOT_FOUND", "serviceId");
  return {
    ...first,
    priceCents: list.reduce((n, s) => n + s.priceCents, 0),
    durationMin: list.reduce((n, s) => n + s.durationMin, 0),
    bufferMin: Math.max(...list.map((s) => s.bufferMin)),
    deposit: list.some((s) => s.deposit),
  };
}

/** Dia dentro do alcance do link e horário livre na agenda de quem atende. */
export async function slotFor(
  tx: Tx,
  tenantId: string,
  svc: Awaited<ReturnType<typeof linkService>>,
  want: { professionalId?: string; date: string; time: string },
  team: Awaited<ReturnType<typeof loadPublicTeam>>,
  now: Date,
): Promise<string | undefined> {
  const [t] = await tx.select({ windowDays: tenants.publicWindowDays }).from(tenants).where(eq(tenants.id, tenantId));
  const today = todayStr(now);
  if (want.date < today || want.date > addDays(today, (t?.windowDays ?? 30) - 1)) return abort("SLOT_TAKEN", "time");
  return proFor(tx, svc, want, team, now);
}

export type Booked = { id: string; status: "confirmed" | "pending_confirmation"; payUrl: string | null; pix: PixCharge | null };

export type BookCoreInput = {
  /** Quem é o cliente: resolvido depois do horário conferido (o link gasta o ticket e cria a ficha só então) */
  client: (paying: boolean) => Promise<string>;
  serviceIds: string[];
  professionalId?: string;
  date: string;
  time: string;
  /** "auto" = sinal quando o serviço pede, senão no atendimento */
  pay: PublicPay | "auto";
  via: "public" | "ai";
  needsOk: boolean;
  afterSlotCheck?: () => Promise<void>;
};

/**
 * Serviço, sinal, horário, gravação e reserva. A exclusão `appointments_no_overlap` é a última trava.
 * Com `needsOk` o agendamento nasce `awaiting_owner`; pagando adiantado, fica reservado até o pagamento.
 */
export async function bookInCore(tx: Tx, tenantId: string, i: BookCoreInput, now: Date): Promise<Booked> {
  const svc = await linkServices(tx, i.serviceIds);
  const [cfg] = await tx
    .select({ pct: tenants.depositPct, deposit: tenants.publicDeposit, payFull: tenants.publicPayFull })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const team = await loadPublicTeam(tx);
  const salonWay = await salonPayWay(tx, tenantId);
  const way = team ? await servicePayWay(tx, svc, salonWay) : salonWay;
  const depositRequired = asksDeposit(
    { depositRequired: svc.deposit, priceCents: svc.priceCents },
    { deposit: !!cfg?.deposit, pct: cfg?.pct ?? 30, way },
  );
  const options = payOptions({ depositRequired }, { needsOk: i.needsOk, payFull: !!cfg?.payFull, way });
  if (!options.length) return abort("NEEDS_WHATSAPP");
  const pay = i.pay === "auto" ? options[0]! : i.pay;
  if (!options.includes(pay)) return abort("VALIDATION", "pay");
  const professionalId = await slotFor(tx, tenantId, svc, i, team, now);
  await i.afterSlotCheck?.();
  const paying = pay !== "local";
  const clientId = await i.client(paying);
  const ins = await insertAppointment(tx, tenantId, {
    clientId,
    serviceIds: i.serviceIds,
    professionalId,
    teamPricing: true,
    date: i.date,
    time: i.time,
    createdBy: null,
  });
  if (!ins.ok) throw new Abort(ins);
  const status: Booked["status"] = i.needsOk || paying ? "pending_confirmation" : "confirmed";
  // `booked_via` põe o agendamento no sino da dona. Com "Espera meu ok" ele nasce `awaiting_owner`: nenhuma mensagem
  // automática sai para a cliente até a dona tocar em Aprovar (ou Recusar) no sino
  await tx.update(appointments).set({ bookedVia: i.via, status, awaitingOwner: i.needsOk }).where(eq(appointments.id, ins.data.id));
  // Quem marcou sozinha sai da lista de espera desses serviços (como quando a dona agenda pela lista)
  for (const serviceId of i.serviceIds) await markBookedForService(tx, clientId, serviceId, ins.data.id);
  if (!paying) return { id: ins.data.id, status, payUrl: null, pix: null };
  const [appt] = await tx
    .select({ price: appointments.priceCents, startsAt: appointments.startsAt, professionalId: appointments.professionalId })
    .from(appointments)
    .where(eq(appointments.id, ins.data.id));
  // O meio é o de agora, de quem atende: a tela pode ter sido aberta antes de a pessoa trocar
  const real = await appointmentPayWay(tx, tenantId, appt.professionalId);
  // Pagamento adiantado: o horário fica reservado (Mercado Pago 30 min; Pix próprio até 2 h, esperando o comprovante)
  const holdUntil = real.way === "pix" ? pixHoldUntil(appt.startsAt, now) : new Date(now.getTime() + HOLD_MINUTES * 60_000);
  if (!holdUntil) return abort("VALIDATION", "pay");
  const requested = payAmount(pay, appt.price, cfg?.pct ?? 30);
  await tx
    .update(appointments)
    .set({ depositRequestedCents: requested, publicHoldUntil: holdUntil })
    .where(eq(appointments.id, ins.data.id));
  if (real.way === "pix") {
    const left = requested - (await appointmentPaidCents(tx, ins.data.id));
    // O crédito do cliente (usado ao marcar) já cobre o pedido: não há o que pagar nem o que esperar
    if (requested > 0 && left <= 0) {
      await tx.update(appointments).set({ status: "confirmed", publicHoldUntil: null }).where(eq(appointments.id, ins.data.id));
      return { id: ins.data.id, status: "confirmed", payUrl: null, pix: null };
    }
    const pix = pixChargeFor(real.receiver, left, holdUntil);
    if (!pix) return abort("PAY_LINK_OFF");
    return { id: ins.data.id, status, payUrl: null, pix };
  }
  const charge = await openCharge(tx, ins.data.id, now, { maxExpiry: holdUntil });
  if (!charge) return abort("PAY_LINK_OFF");
  return { id: ins.data.id, status, payUrl: payLinkUrl(charge.linkToken), pix: null };
}
