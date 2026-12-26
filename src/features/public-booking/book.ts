import "server-only";
import { and, count, eq, gt, inArray, isNull } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { CLIENT_LINK } from "@/db/author";
import { appointments, clients, publicBookingCodes, services, tenants } from "@/db/schema";
import { insertAppointment } from "@/features/appointments/core";
import { lockTenant } from "@/features/blocks/core";
import { loadFreeSlots } from "@/features/hours/free";
import { syncAppointmentSafe } from "@/features/google/server";
import { openCharge } from "@/features/payments/charges";
import { appointmentPaidCents } from "@/features/wallet/core";
import { payLinkUrl } from "@/features/payments/urls";
import { sendBookingNow } from "@/features/messaging/booking-send";
import { publicBookingText, publicBookingUrl } from "@/features/notifications/core";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipientsOf } from "@/features/push/recipients-server";
import { pushFromEnv } from "@/features/push/webpush";
import { addToWaitlist, markBookedForService } from "@/features/waitlist/core";
import type { Shift } from "@/features/waitlist/rules";
import { addDays, isDateStr, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { hasPgCode } from "@/lib/pg-error";
import { matchClients, realDeps, type OtpDeps } from "./otp";
import { deviceIdentity } from "./identity";
import { hashTicket } from "./otp-rules";
import { asksDeposit, HOLD_MINUTES, payAmount, payOptions, pixHoldUntil, type PixCharge, type PublicPay } from "./pay-rules";
import { tenantBySlug } from "./public";
import { loadAnySlots, loadPublicTeam, prosFor } from "./offers";
import { appointmentPayWay, pixChargeFor, salonPayWay, servicePayWay } from "./pay-way";

export type BookDeps = Pick<OtpDeps, "whatsappOpen"> & {
  /** Depois do commit: confirmação à cliente e aviso à dona. Troca de teste; em produção é `notifyBooked`. */
  afterBooked: (tenantId: string, appointmentId: string, now: Date) => Promise<void>;
  /** Só para teste: roda entre a conferência do horário e o INSERT, para provar a trava final do banco. Nunca vem da entrada pública. */
  afterSlotCheck?: () => Promise<void>;
};
const realBookDeps: BookDeps = { whatsappOpen: realDeps.whatsappOpen, afterBooked: notifyBooked };

type Birthday = { day: number; month: number };

/** Lançada de dentro da transação para desfazer tudo (ticket gasto, cliente criada) e devolver o motivo. */
class Abort extends Error {
  constructor(readonly result: ActionResult<never>) {
    super("public_booking_abort");
  }
}
const abort = (code: ErrorCode, field?: string): never => {
  throw new Abort(fail(code, field));
};

/**
 * Gasta o ticket de forma atômica: o UPDATE só acerta se ele é deste estabelecimento, não venceu e não foi usado.
 * Dois pedidos com o mesmo ticket não passam juntos (o 2º espera a linha e a vê usada). Roda na mesma transação do
 * agendamento: se algo falha depois (horário tomado, nome faltando), tudo volta e o ticket segue valendo até vencer.
 */
async function consumeTicket(tx: Tx, tenantId: string, ticket: string, now: Date): Promise<string> {
  const [row] = await tx
    .update(publicBookingCodes)
    .set({ ticketUsedAt: now })
    .where(
      and(
        eq(publicBookingCodes.tenantId, tenantId),
        eq(publicBookingCodes.ticketHash, hashTicket(ticket)),
        isNull(publicBookingCodes.ticketUsedAt),
        gt(publicBookingCodes.ticketExpiresAt, now),
      ),
    )
    .returning({ phone: publicBookingCodes.phoneE164 });
  return row?.phone ?? abort("TICKET_INVALID");
}

/** Quem está agendando: ticket (gasto, 1 uso) ou aparelho lembrado (não gasta nada). Sem nenhum dos dois, ou inválido → TICKET_INVALID. */
async function phoneFor(tx: Tx, tenantId: string, who: { ticket?: string; device?: string }, now: Date): Promise<string> {
  if (who.ticket) return consumeTicket(tx, tenantId, who.ticket, now);
  if (who.device) return (await deviceIdentity(tx, tenantId, who.device, now))?.phone ?? abort("TICKET_INVALID");
  return abort("TICKET_INVALID");
}

/** Teto de horários vivos marcados pelo link por cliente (aparelho lembrado não cria reservas sem fim). */
export const PUBLIC_MAX_LIVE = 3;

/**
 * Limite por cliente do link: com reserva de pagamento aberta não entra outro pagar-agora, e no máximo
 * `PUBLIC_MAX_LIVE` horários vivos futuros marcados pelo link. Dentro da transação (com `lockTenant`), então não há corrida.
 */
async function enforceClientLimit(tx: Tx, clientId: string, paying: boolean, now: Date): Promise<void> {
  const mine = and(eq(appointments.clientId, clientId), eq(appointments.bookedVia, "public"));
  if (paying) {
    const [h] = await tx
      .select({ n: count() })
      .from(appointments)
      .where(and(mine, gt(appointments.publicHoldUntil, now)));
    if ((h?.n ?? 0) > 0) return abort("PUBLIC_LIMIT");
  }
  const [live] = await tx
    .select({ n: count() })
    .from(appointments)
    .where(
      and(mine, inArray(appointments.status, ["pending_confirmation", "confirmed", "reschedule_requested"]), gt(appointments.startsAt, now)),
    );
  if ((live?.n ?? 0) >= PUBLIC_MAX_LIVE) return abort("PUBLIC_LIMIT");
}

const validBirthday = (b: Birthday) =>
  Number.isInteger(b.day) &&
  Number.isInteger(b.month) &&
  b.month >= 1 &&
  b.month <= 12 &&
  b.day >= 1 &&
  // 2024 é bissexto: 29/02 vale
  new Date(Date.UTC(2024, b.month - 1, b.day)).getUTCDate() === b.day;

/**
 * A cliente do telefone verificado (com e sem o nono dígito). Só cria uma nova se não existe; aí o nome é obrigatório.
 * O aniversário só entra em cliente nova ou que ainda não tem (nunca sobrescreve).
 */
async function clientFor(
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
async function linkService(tx: Tx, serviceId: string) {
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

/** Link ligado e WhatsApp aberto (sem ele o código não chega e a confirmação não sai). */
async function openTenant(slug: string, deps: Pick<OtpDeps, "whatsappOpen">) {
  const t = await tenantBySlug(slug);
  if (!t) return abort("NOT_FOUND");
  if (!t.whatsappConnected || !(await deps.whatsappOpen(t.id))) return abort("WHATSAPP_OFF");
  return t;
}

/** Roda o corpo; `Abort` vira o resultado de erro (a transação já voltou), qualquer outro erro vira UNKNOWN com log. */
async function guarded<T>(msg: string, run: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Abort) return e.result;
    // Última trava do horário: a exclusão `appointments_no_overlap` (23P01) venceu uma corrida
    if (hasPgCode(e, "23P01")) return fail("SLOT_TAKEN", "time");
    log("error", msg, errCode(e));
    return fail("UNKNOWN");
  }
}

/**
 * Confirma o agendamento do link. Numa transação só: trava o estabelecimento, gasta o ticket, acha/cria a cliente,
 * reconfere o horário na agenda de quem atende (`proFor`) e grava por `insertAppointment`. A exclusão `appointments_no_overlap` é a última
 * trava: quem perde a corrida recebe SLOT_TAKEN e a transação inteira volta (ticket intacto para escolher outro horário).
 * Com `public_needs_ok` o agendamento fica `pending_confirmation` + `awaiting_owner` (sem mensagem à cliente até a dona
 * aprovar no sino); senão, `confirmed`.
 * Depois do commit: confirmação à cliente (WhatsApp, só se não espera o ok da dona), Google Agenda e aviso à dona (push);
 * falha nisso nunca derruba o agendamento.
 */
export async function bookPublic(
  slug: string,
  input: {
    ticket?: string;
    device?: string;
    serviceId: string;
    professionalId?: string;
    date: string;
    time: string;
    name?: string;
    birthday?: Birthday;
    pay?: PublicPay;
  },
  now: Date,
  deps: BookDeps = realBookDeps,
): Promise<ActionResult<{ status: "confirmed" | "pending_confirmation"; payUrl: string | null; pix: PixCharge | null }>> {
  return guarded("public_book_failed", async () => {
    if (!isDateStr(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) return fail("VALIDATION");
    if (input.birthday && !validBirthday(input.birthday)) return fail("VALIDATION", "birthday");
    const t = await openTenant(slug, deps);
    const done = await withTenant(t.id, async (tx) => {
      // Um agendamento por vez por estabelecimento: a conferência do horário e o INSERT enxergam o mesmo estado
      await lockTenant(tx, t.id);
      const phone = await phoneFor(tx, t.id, input, now);
      const svc = await linkService(tx, input.serviceId);
      const [cfg] = await tx
        .select({ needsOk: tenants.publicNeedsOk, pct: tenants.depositPct, deposit: tenants.publicDeposit })
        .from(tenants)
        .where(eq(tenants.id, t.id));
      // Como pagar: fora das opções do serviço, sem nenhuma opção = sinal sem pagamento online (WhatsApp); senão pedido inválido
      const pay = input.pay ?? "local";
      const team = await loadPublicTeam(tx);
      const salonWay = await salonPayWay(tx, t.id);
      const way = team ? await servicePayWay(tx, svc, salonWay) : salonWay;
      const depositRequired = asksDeposit(
        { depositRequired: svc.deposit, priceCents: svc.priceCents },
        { deposit: !!cfg?.deposit, pct: cfg?.pct ?? 30, way },
      );
      const options = payOptions({ depositRequired }, { needsOk: !!cfg?.needsOk, payFull: t.payFull, way });
      if (!options.length) return abort("NEEDS_WHATSAPP");
      if (!options.includes(pay)) return abort("VALIDATION", "pay");
      const today = todayStr(now);
      if (input.date < today || input.date > addDays(today, t.windowDays - 1)) return abort("SLOT_TAKEN", "time");
      const professionalId = await proFor(tx, svc, input, team, now);
      await deps.afterSlotCheck?.();
      const client = await clientFor(tx, t.id, phone, input.name, input.birthday);
      await enforceClientLimit(tx, client.id, pay !== "local", now);
      const ins = await insertAppointment(tx, t.id, {
        clientId: client.id,
        serviceId: input.serviceId,
        professionalId,
        teamPricing: true,
        date: input.date,
        time: input.time,
        createdBy: null,
      });
      if (!ins.ok) throw new Abort(ins);
      const needsOk = !!cfg?.needsOk;
      const paying = pay !== "local";
      const status: "confirmed" | "pending_confirmation" = needsOk || paying ? "pending_confirmation" : "confirmed";
      // `booked_via` põe o agendamento no sino da dona. Com "Espera meu ok" ele nasce `awaiting_owner`: nenhuma mensagem
      // automática sai para a cliente até a dona tocar em Aprovar (ou Recusar) no sino
      await tx
        .update(appointments)
        .set({ bookedVia: "public", status, awaitingOwner: needsOk })
        .where(eq(appointments.id, ins.data.id));
      // Quem marcou sozinha sai da lista de espera desse serviço (como quando a dona agenda pela lista)
      await markBookedForService(tx, client.id, input.serviceId, ins.data.id);
      if (!paying) return { id: ins.data.id, status, payUrl: null, pix: null };
      const [appt] = await tx
        .select({ price: appointments.priceCents, startsAt: appointments.startsAt, professionalId: appointments.professionalId })
        .from(appointments)
        .where(eq(appointments.id, ins.data.id));
      // O meio é o de agora, de quem atende: a tela pode ter sido aberta antes de a pessoa trocar
      const real = await appointmentPayWay(tx, t.id, appt.professionalId);
      // Pagamento adiantado: o horário fica reservado (Mercado Pago 30 min; Pix próprio até 2 h, esperando o comprovante)
      const holdUntil =
        real.way === "pix" ? pixHoldUntil(appt.startsAt, now) : new Date(now.getTime() + HOLD_MINUTES * 60_000);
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
          return { id: ins.data.id, status: "confirmed" as const, payUrl: null, pix: null };
        }
        const pix = pixChargeFor(real.receiver, left, holdUntil);
        if (!pix) return abort("PAY_LINK_OFF");
        return { id: ins.data.id, status, payUrl: null, pix };
      }
      const charge = await openCharge(tx, ins.data.id, now, { maxExpiry: holdUntil });
      if (!charge) return abort("PAY_LINK_OFF");
      return { id: ins.data.id, status, payUrl: payLinkUrl(charge.linkToken), pix: null };
    }, CLIENT_LINK);
    try {
      await deps.afterBooked(t.id, done.id, now);
    } catch (e) {
      log("warn", "public_book_after_failed", errCode(e));
    }
    return ok({ status: done.status, payUrl: done.payUrl, pix: done.pix });
  });
}

/**
 * Depois do commit: confirmação à cliente com o texto de hoje (`sendBookingNow` já respeita SAIR, falta de telefone,
 * WhatsApp fora e "Espera meu ok"), Google Agenda e push à dona. Cada parte falha sozinha, sem afetar as outras nem o agendamento.
 */
export async function notifyBooked(tenantId: string, appointmentId: string, now: Date): Promise<void> {
  const sent = await sendBookingNow(tenantId, appointmentId, now).catch((e) => {
    log("warn", "public_book_confirm_failed", errCode(e));
    return null;
  });
  // Cliente com SAIR, sem como receber ou esperando o ok da dona não é erro: só fica registrado
  if (sent && !sent.ok) log("info", "public_book_confirm_skipped", { code: sent.code });
  // Igual a quando a dona agenda no app: o horário vai para o Google Agenda (nunca lança)
  await syncAppointmentSafe(tenantId, appointmentId);
  try {
    const push = pushFromEnv();
    if (!push) return;
    const [a] = await withTenant(tenantId, (tx) =>
      tx
        .select({
          professionalId: appointments.professionalId,
          startsAt: appointments.startsAt,
          client: clients.name,
          awaiting: appointments.awaitingOwner,
          hold: appointments.publicHoldUntil,
        })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .where(eq(appointments.id, appointmentId)),
    );
    if (!a) return;
    const only = await appointmentRecipientsOf(tenantId, a.professionalId);
    await withTenant(tenantId, (tx) =>
      sendToAll(
        tx,
        push,
        {
          title: a.awaiting
            ? "Agendamento esperando seu ok"
            : a.hold
              ? "Novo agendamento pelo link (aguardando pagamento)"
              : "Novo agendamento pelo link",
          body: publicBookingText(a.client, a.startsAt),
          url: publicBookingUrl(a.startsAt),
          tag: "agendamento-link",
        },
        only,
      ),
    );
  } catch (e) {
    log("warn", "public_book_push_failed", errCode(e));
  }
}

/** Entra na lista de espera pelo link: mesmas regras de ticket e de cliente do agendamento (gasta o ticket). */
export async function joinWaitlistPublic(
  slug: string,
  input: { ticket?: string; device?: string; serviceId: string; weekdays: number[]; shifts: Shift[]; name?: string },
  now: Date,
  deps: Pick<BookDeps, "whatsappOpen"> = realBookDeps,
): Promise<ActionResult> {
  return guarded("public_waitlist_failed", async () => {
    const okDays = input.weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && input.weekdays.length <= 7;
    const okShifts = input.shifts.every((s) => s === "manha" || s === "tarde" || s === "noite") && input.shifts.length <= 3;
    if (!okDays || !okShifts) return fail("VALIDATION");
    const t = await openTenant(slug, deps);
    await withTenant(t.id, async (tx) => {
      await lockTenant(tx, t.id);
      const phone = await phoneFor(tx, t.id, input, now);
      if ((await linkService(tx, input.serviceId)).deposit) return abort("NEEDS_WHATSAPP");
      const client = await clientFor(tx, t.id, phone, input.name, undefined);
      const res = await addToWaitlist(
        tx,
        t.id,
        { clientId: client.id, serviceIds: [input.serviceId], weekdays: input.weekdays, shifts: input.shifts, source: "public" },
        now,
      );
      if (!res.ok) throw new Abort(res);
    });
    return ok();
  });
}
