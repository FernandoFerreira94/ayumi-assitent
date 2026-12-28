import { replaceOpenOffers } from "@/features/reschedule-offers/state";
import { and, asc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import {
  appointmentRatings,
  appointmentServices,
  appointments,
  clientLedger,
  clients,
  fixedSlots,
  professionals,
  services,
} from "@/db/schema";
import { bookableFor } from "@/features/services/team-core";
import { lockTenant, overlapsBlock } from "@/features/blocks/core";
import { undoConsumption } from "@/features/consumption/core";
import { returnDue } from "@/features/returns/rules";
import { defaultProfessionalId } from "@/features/team/professional";
import {
  moneyPayee,
  AUTO_DONE_REASON,
  appointmentPaidCents,
  lastPaymentMethod,
  livePaidCents,
  livePayments,
  owedCentsSql,
  paidCentsSql,
  recordPayment,
  refundCredit,
  reverseAppointmentPayments,
  sessionCoverOf,
  settleStatusChange,
  useCredit,
} from "@/features/wallet/core";
import { owedCents, type Outcome } from "@/features/wallet/rules";
import { pickSession, reserveSession, sessionUseSql } from "@/features/wallet/packages";
import { totalWithSession } from "@/features/wallet/session-use";
import { pickPromotion } from "@/features/wallet/promotions";
import { claimGift, giftOffCents, pickBirthdayGift, syncGiftWithStatus } from "@/features/clients/birthday-gift";
import { toInstant, todayStr } from "@/lib/dates";
import { fail, failReserved, ok, type ActionResult } from "@/lib/errors";
import { isDuration } from "./duration";
import { canConclude, canMarkNoShow } from "./no-show";
import type { PaymentInput } from "./payment";
import { linkScheduleStillValid } from "@/features/payments/link-schedule";
import { markBooked } from "@/features/waitlist/core";
import { isFullRequest, isReserved } from "./reservation";
import { applyDiscount, type Discount } from "./pricing";
import { canEditDetails, identityLock, lowerCredit, priceAfterEdit, raiseEffect, sameServices, servicesSubtotal } from "./edit-details";
import type { Status } from "./schema";

/** Nome dos serviços do atendimento ("Escova + Hidratação"); sem a lista nova, o serviço principal. */
export const serviceLabel = sql<string>`coalesce((
  select string_agg(s.name, ' + ' order by x.position)
  from appointment_services x join services s on s.id = x.service_id
  where x.appointment_id = ${appointments.id}
), ${services.name})`;

/** Cada serviço com o valor cheio dele, para dividir o total na pizza do Financeiro. */
const serviceParts = sql<{ name: string; cents: number }[] | string | null>`(
  select json_agg(json_build_object('name', s.name, 'cents', x.price_cents) order by x.position)
  from appointment_services x join services s on s.id = x.service_id
  where x.appointment_id = ${appointments.id}
)`;

export type BookingInput = {
  clientId: string;
  date: string;
  time: string;
  /** Na ordem escolhida; o primeiro vira o serviço principal. */
  serviceIds?: string[];
  /** Forma antiga (um serviço só). */
  serviceId?: string;
  discount?: Discount | null;
  /** Extra (valor a mais em centavos + descrição opcional); soma no total, não na duração. */
  extra?: { cents: number; label: string | null } | null;
  /** Duração ajustada para este atendimento (min); sem ela, a soma do catálogo. Não muda o valor. */
  durationMin?: number | null;
  /** Observação livre, ex.: motivo do desconto. */
  notes?: string | null;
  /** Já pagou ao agendar (tudo ou só o sinal, `amountCents`); a forma é opcional. */
  payment?: PaymentInput | null;
  /** "Pedir sinal": valor pedido à cliente em centavos (vai na mensagem; não é pagamento). */
  depositRequestCents?: number | null;
  /** Quando o link do pagamento sai (já validado); só vale com pedido. Null = o link vai na hora. */
  depositLinkAt?: Date | null;
  /** Quem agendou (vai no extrato da carteira). */
  createdBy?: string | null;
  /** Usar a promoção de desconto que estiver valendo (a folha mostra e deixa desligar). */
  usePromotion?: boolean;
  /** Promoção em %: o desconto vale também sobre o valor adicional (padrão: só sobre o serviço). */
  promotionOnExtra?: boolean;
  /** Usar a sessão do pacote da cliente (padrão sim; a folha mostra e deixa desligar). */
  usePackage?: boolean;
  /** Quem atende; sem ela, a profissional padrão do salão. */
  professionalId?: string;
  /** Só este pacote pode dar a sessão (o recém-vendido no agendar); sem cobrir os serviços, falha com VALIDATION. */
  packageId?: string;
  /** Cancela esta reserva e usa o horário dela, na mesma transação (falhou o agendamento = nada é cancelado). */
  replace?: ReplaceReserved;
  /** Usar o presente de aniversário da cliente, se tiver (só vale sem promoção, pacote nem desconto digitado). */
  useBirthdayGift?: boolean;
  /** Folha de agendar: só o que quem atende faz, no preço e tempo dela. Link público e lista de espera: catálogo. */
  teamPricing?: boolean;
  /** Veio do aviso da lista de espera: a entrada vira "booked" na mesma transação (conflito = continua esperando). */
  waitlistEntryId?: string;
  /** Horário fixo que está marcando (0136). */
  fixedSlotId?: string;
  /** Data da série que este horário cumpre (padrão: a própria data); só vale com `fixedSlotId`. */
  fixedDate?: string;
};

/** Busca os serviços na ordem pedida; null se algum não existe, está pausado ou foi excluído. */
async function bookableServices(tx: Tx, ids: string[]) {
  const rows = await tx.select().from(services).where(inArray(services.id, ids));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const list = ids.map((id) => byId.get(id));
  return list.every((x) => x && x.active && x.bookable) ? (list as (typeof rows)[number][]) : null;
}

/** Troca a lista de serviços do atendimento (apaga a antiga e grava a nova, na ordem). */
async function writeServices(
  tx: Tx,
  tenantId: string,
  appointmentId: string,
  list: { id: string; priceCents: number; durationMin: number }[],
) {
  await tx.delete(appointmentServices).where(eq(appointmentServices.appointmentId, appointmentId));
  await tx.insert(appointmentServices).values(
    list.map((x, position) => ({
      appointmentId,
      tenantId,
      serviceId: x.id,
      position,
      priceCents: x.priceCents,
      durationMin: x.durationMin,
    })),
  );
}

/** Quem vai ficar com o horário de uma reserva cancelada (a tela pergunta antes; o servidor só confere). */
export type ReplaceReserved = { reservedId: string; notifyClient: boolean };

class RollbackWith extends Error {
  constructor(readonly result: ActionResult<never>) {
    super("rollback");
  }
}

/**
 * Roda `fn` num savepoint: se devolver falha, desfaz tudo o que ela gravou (inclusive o cancelamento da reserva)
 * e devolve a falha. Sem isso, a transação de fora confirmaria o cancelamento mesmo com o agendamento recusado.
 */
async function inSavepoint<T>(tx: Tx, fn: (sp: Tx) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await tx.transaction(async (sp) => {
      const r = await fn(sp);
      if (!r.ok) throw new RollbackWith(r);
      return r;
    });
  } catch (e) {
    if (e instanceof RollbackWith) return e.result;
    throw e;
  }
}

/** O que o atendimento ocupa hoje, para o bloqueio que já o cobria não impedir a edição (ver `overlapsBlock`). */
const heldSpan = (a: { startsAt: Date; blockedUntil: Date }) => ({ startsAt: a.startsAt, endsAt: a.blockedUntil });

/** Atendimentos vivos que esbarram no intervalo (o mesmo que a trava `appointments_no_overlap` enxerga). */
async function overlapping(tx: Tx, startsAt: Date, blockedUntil: Date, ignoreId?: string, professionalId?: string | null) {
  return tx
    .select({
      id: appointments.id,
      status: appointments.status,
      startsAt: appointments.startsAt,
      depositRequestedCents: appointments.depositRequestedCents,
      paidCents: paidCentsSql,
    })
    .from(appointments)
    .where(
      and(
        ne(appointments.status, "cancelled"),
        ignoreId ? ne(appointments.id, ignoreId) : undefined,
        // Cada profissional tem a sua agenda (a trava do banco também é por profissional)
        professionalId ? eq(appointments.professionalId, professionalId) : undefined,
        sql`tstzrange(${appointments.startsAt}, ${appointments.blockedUntil}) && tstzrange(${startsAt.toISOString()}::timestamptz, ${blockedUntil.toISOString()}::timestamptz)`,
      ),
    );
}

/**
 * Id da reserva que é a ÚNICA coisa no caminho do intervalo; null se está livre ou se há outro ocupado junto
 * (nesse caso trocar a reserva não adianta e quem chama deixa seguir para o SLOT_TAKEN de sempre).
 */
export async function findReservedConflict(
  tx: Tx,
  startsAt: Date,
  blockedUntil: Date,
  ignoreId?: string,
  now: Date = new Date(),
  professionalId?: string | null,
): Promise<string | null> {
  const rows = await overlapping(tx, startsAt, blockedUntil, ignoreId, professionalId);
  return rows.length === 1 && isReserved(rows[0]!, now) ? rows[0]!.id : null;
}

/**
 * Cancela a reserva para o horário ser usado, na transação de quem chama. Trava a linha e confere de novo que
 * ainda é reserva: se a cliente pagou no meio, `RESERVATION_PAID` e nada muda. O pago parcial vira crédito dela
 * e o aviso de cancelamento sai pelo worker (`notifyClient`).
 */
export async function takeReservedSlot(
  tx: Tx,
  reservedId: string,
  opts: { notifyClient: boolean; createdBy: string | null; now: Date },
): Promise<ActionResult<{ wallet: Outcome | null }>> {
  // Trava primeiro e lê o pago depois: em READ COMMITTED a subquery do ledger usa o snapshot do início do
  // statement, então num SELECT só ela não enxergaria um pagamento (webhook) que commitou enquanto o
  // FOR UPDATE esperava, e a cliente que acabou de pagar perderia o horário.
  await tx.select({ id: appointments.id }).from(appointments).where(eq(appointments.id, reservedId)).for("update");
  const [r] = await tx
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      depositRequestedCents: appointments.depositRequestedCents,
      paidCents: paidCentsSql,
    })
    .from(appointments)
    .where(eq(appointments.id, reservedId));
  if (!r || !isReserved(r, opts.now)) return fail("RESERVATION_PAID");
  return setStatus(tx, reservedId, "cancelled", opts.now, opts.createdBy, opts.notifyClient);
}

/**
 * Porteiro do horário (depois de `lockTenant`): se o único que atrapalha é uma reserva, sem `replace` devolve
 * SLOT_RESERVED; com `replace` cancela aquela reserva. Qualquer outro caso segue e a trava do banco decide.
 * `ok(true)` = cancelou uma reserva (a chamada precisa estar num savepoint).
 */
async function claimReservedSlot(
  tx: Tx,
  args: {
    startsAt: Date;
    blockedUntil: Date;
    ignoreId?: string;
    replace?: ReplaceReserved;
    createdBy: string | null;
    field?: string;
    professionalId?: string | null;
  },
): Promise<ActionResult<boolean>> {
  const now = new Date();
  const rows = await overlapping(tx, args.startsAt, args.blockedUntil, args.ignoreId, args.professionalId);
  if (rows.length !== 1) return ok(false);
  const only = rows[0]!;
  const { replace } = args;
  if (replace && only.id === replace.reservedId) {
    const r = await takeReservedSlot(tx, only.id, { notifyClient: replace.notifyClient, createdBy: args.createdBy, now });
    return r.ok ? ok(true) : r;
  }
  // Outra reserva que não a combinada (ou nenhuma combinada): a tela pergunta de novo
  return isReserved(only, now) ? failReserved(only.id, args.field) : ok(false);
}

function pgCode(e: unknown): string | undefined {
  const x = e as { code?: string; cause?: { code?: string } };
  return x.cause?.code ?? x.code;
}

type Inserted = ActionResult<{
  id: string;
  credit: number;
  session: { name: string; left: number; total: number } | null;
  promotion: { name: string | null; offCents: number; used: number; maxClients: number | null } | null;
  birthdayGift: { pct: number; offCents: number } | null;
}>;

export function insertAppointment(tx: Tx, tenantId: string, input: BookingInput): Promise<Inserted> {
  return input.replace
    ? inSavepoint(tx, (sp) => insertAppointmentIn(sp, tenantId, input))
    : insertAppointmentIn(tx, tenantId, input);
}

async function insertAppointmentIn(tx: Tx, tenantId: string, input: BookingInput): Promise<Inserted> {
  const ids = [...new Set(input.serviceIds?.length ? input.serviceIds : input.serviceId ? [input.serviceId] : [])];
  if (ids.length === 0 || ids.length > 5) return fail("VALIDATION", "serviceIds");
  let list = await bookableServices(tx, ids);
  const [cli] = await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, input.clientId));
  // pausado ou excluído não entra em agendamento novo
  if (!list) return fail("VALIDATION", "serviceIds");
  if (!cli) return fail("VALIDATION", "clientId");
  if (input.durationMin != null && !isDuration(input.durationMin)) return fail("VALIDATION", "durationMin");
  await lockTenant(tx, tenantId);
  const professionalId = input.professionalId ?? (await defaultProfessionalId(tx, tenantId));
  if (input.teamPricing) {
    const mine = new Map((await bookableFor(tx, professionalId)).map((s) => [s.id, s]));
    if (!ids.every((id) => mine.has(id))) return fail("VALIDATION", "serviceIds");
    list = list.map((x) => ({ ...x, priceCents: mine.get(x.id)!.priceCents, durationMin: mine.get(x.id)!.durationMin }));
  }
  const durationMin = input.durationMin ?? list.reduce((m, x) => m + x.durationMin, 0);
  // Um intervalo só, no fim: o maior entre os serviços escolhidos
  const bufferMin = Math.max(...list.map((x) => x.bufferMin));
  const startsAt = toInstant(input.date, input.time);
  const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);
  // Pacote da cliente para um dos serviços (valendo no dia): o serviço entra pelo valor da sessão, já pago
  const pick = input.usePackage === false ? null : await pickSession(tx, cli.id, ids, input.date, professionalId, input.packageId);
  if (input.packageId && !pick) return fail("VALIDATION", "serviceIds");
  // Extra: soma no total (e no que a cliente paga); o pacote e o desconto não cobrem
  const extraCents = input.extra && input.extra.cents > 0 ? input.extra.cents : 0;
  if (extraCents >= 10_000_000) return fail("VALIDATION", "extraValue");
  // Promoção de desconto: não soma com desconto digitado nem com sessão de pacote; a vaga é contada aqui (lock)
  const promo =
    input.usePromotion && !input.discount && !pick
      ? await pickPromotion(tx, {
          clientId: cli.id,
          booked: list,
          today: todayStr(),
          professionalId,
          extraCents: input.promotionOnExtra ? extraCents : 0,
        })
      : null;
  // Presente de aniversário: só se nada mais baixou o preço (promoção, sessão de pacote, desconto digitado)
  const subtotalCents = list.reduce((c, x) => c + x.priceCents, 0);
  const giftPick =
    input.useBirthdayGift && !promo && !pick && !input.discount
      ? await pickBirthdayGift(tx, cli.id, input.date, true)
      : null;
  const giftOff = giftPick ? giftOffCents(subtotalCents, giftPick.pct) : 0;
  const gift = giftPick && giftOff > 0 ? giftPick : null;
  // Guardada em R$ (o valor certo, mesmo se a promoção cobre só parte dos serviços)
  const discount = promo
    ? { kind: "brl" as const, value: promo.offCents }
    : gift
      ? { kind: "brl" as const, value: giftOff }
      : (input.discount ?? null);
  const priced = applyDiscount(subtotalCents, discount);
  const { discountCents } = priced;
  // a sessão cobre 1 serviço do pacote (o mais caro entre os agendados) e entra pelo valor da sessão
  const withSession = totalWithSession(priced.totalCents, list, pick);
  const totalCents = withSession.totalCents + extraCents;
  const owed = withSession.owedCents + extraCents;
  // Recebido acima do que falta é erro (cortar o valor gravaria como pago por inteiro); sem valor = pagou tudo
  if ((input.payment?.amountCents ?? 0) > owed) return fail("VALIDATION", "depositAmount");
  const paidNow = input.payment ? Math.min(owed, input.payment.amountCents ?? owed) : 0;
  // Pedido à cliente: até o total (igual ao total = "pagamento total"); acima disso é erro. Sem nada a pagar
  // (pacote cobre tudo), não pede
  const requested = input.payment ? null : (input.depositRequestCents ?? null);
  if (requested !== null && owed > 0 && requested > owed) return fail("VALIDATION", "depositAmount");
  const depositRequestedCents = requested && owed > 0 ? requested : null;
  const blockedUntil = new Date(endsAt.getTime() + bufferMin * 60_000);
  if (await overlapsBlock(tx, professionalId, startsAt, blockedUntil)) return fail("SLOT_TAKEN", "time");
  const claim = await claimReservedSlot(tx, {
    startsAt,
    blockedUntil,
    replace: input.replace,
    createdBy: input.createdBy ?? null,
    professionalId,
  });
  if (!claim.ok) return claim;
  try {
    const row = await tx.transaction(async (sp) => {
      const [r] = await sp
        .insert(appointments)
        .values({
          tenantId,
          professionalId,
          clientId: cli.id,
          serviceId: list[0]!.id,
          startsAt,
          endsAt,
          bufferMin,
          priceCents: totalCents,
          discountKind: discount?.kind ?? null,
          discountValue: discount?.value ?? null,
          discountCents,
          extraCents,
          extraLabel: extraCents ? input.extra?.label?.trim().slice(0, 60) || null : null,
          promotionId: promo?.id ?? null,
          birthdayGiftId: gift?.id ?? null,
          notes: input.notes || null,
          // Sinal (menos que o total) não marca como pago: fica "Sinal R$ X · falta R$ Y"
          paidAt: (input.payment || pick) && paidNow >= owed ? new Date() : null,
          // A forma no atendimento é a do pagamento completo (o banco exige paid_at); a do sinal fica no extrato
          paymentMethod: input.payment && paidNow >= owed ? input.payment.method : null,
          // Só dinheiro recebido entra no caixa de quem agendou (sessão de pacote não)
          paidBy: input.payment && paidNow >= owed ? (input.createdBy ?? null) : null,
          clientPackageId: pick?.clientPackageId ?? null,
          fixedSlotId: input.fixedSlotId ?? null,
          fixedDate: input.fixedSlotId ? (input.fixedDate ?? input.date) : null,
          depositRequestedCents,
          depositLinkAt: depositRequestedCents ? (input.depositLinkAt ?? null) : null,
          // Fica confirmado quando a cliente responder "1" ao lembrete da véspera
          status: "pending_confirmation",
        })
        .returning({ id: appointments.id });
      await writeServices(sp, tenantId, r.id, list);
      // O presente fica preso a este horário (a linha foi travada em pickBirthdayGift)
      if (gift) await claimGift(sp, gift.id, r.id);
      if (pick)
        await reserveSession(sp, { tenantId, clientId: cli.id, appointmentId: r.id, pick, createdBy: input.createdBy });
      // Carteira: crédito da cliente paga primeiro, sozinho; o "já pagou"/sinal cobre o resto
      const credit = await useCredit(sp, {
        tenantId,
        clientId: cli.id,
        appointmentId: r.id,
        upTo: owed - paidNow,
        createdBy: input.createdBy,
      });
      if (credit > 0 && paidNow + credit >= owed)
        await sp
          .update(appointments)
          .set({ paidAt: new Date(), paidBy: paidNow > 0 ? (input.createdBy ?? null) : null })
          .where(eq(appointments.id, r.id));
      if (input.payment)
        await recordPayment(sp, {
          tenantId,
          clientId: cli.id,
          appointmentId: r.id,
          amountCents: paidNow,
          method: input.payment.method,
          createdBy: input.createdBy,
        });
      // Entrada de outro estúdio (RLS), de outra cliente ou que já saiu da fila só devolve false: o agendamento segue
      if (input.waitlistEntryId) await markBooked(sp, input.waitlistEntryId, cli.id, r.id);
      return {
        id: r.id,
        credit,
        session: pick ? { name: pick.name, left: pick.left, total: pick.total } : null,
        promotion: promo
          ? { name: promo.name, offCents: promo.offCents, used: promo.used, maxClients: promo.maxClients }
          : null,
        birthdayGift: gift ? { pct: gift.pct, offCents: giftOff } : null,
      };
    });
    return ok(row);
  } catch (e) {
    // 23P01 = exclusion_violation (horário sobreposto)
    if (pgCode(e) === "23P01") return fail("SLOT_TAKEN", "time");
    throw e;
  }
}

/**
 * Data prevista do retorno de um atendimento: o menor retorno entre os serviços dele (os de
 * `appointment_services` e o principal), contado do dia do atendimento no fuso do estúdio.
 */
async function returnDueFor(tx: Tx, id: string): Promise<string | null> {
  const [row] = await tx
    .select({ startsAt: appointments.startsAt, serviceId: appointments.serviceId })
    .from(appointments)
    .where(eq(appointments.id, id));
  if (!row) return null;
  const list = await tx
    .select({ returnDays: services.returnDays })
    .from(services)
    .where(
      sql`${services.id} = ${row.serviceId} or ${services.id} in (select ${appointmentServices.serviceId} from ${appointmentServices} where ${appointmentServices.appointmentId} = ${id})`,
    );
  return returnDue(todayStr(row.startsAt), list);
}

/**
 * Muda o status. Concluir grava a data prevista do retorno (se algum serviço tem retorno);
 * qualquer outro status (inclusive o Desfazer) limpa a data e o "Não precisa".
 * Faltou só vale depois do horário de início (`NO_SHOW_TOO_EARLY` antes disso).
 */
/** O aviso de cancelamento espera o Desfazer (6 s) passar antes de poder sair (o worker manda). */
export const CANCEL_WAIT_MS = 15_000;

export async function setStatus(
  tx: Tx,
  id: string,
  status: Status,
  now: Date = new Date(),
  createdBy?: string | null,
  /** Cancelar avisando a cliente no WhatsApp ("Avisar a cliente?", ligado por padrão na tela) */
  notifyClient = false,
  /** Data da baixa ao concluir (a conclusão automática usa o fim do atendimento, não a hora da rodada) */
  paidAt?: Date,
): Promise<ActionResult<{ wallet: Outcome | null }>> {
  const [before] = await tx
    .select({ startsAt: appointments.startsAt, status: appointments.status })
    .from(appointments)
    .where(eq(appointments.id, id));
  if (!before) return fail("NOT_ALLOWED");
  // Falta só depois do horário de início (a tela já esconde; aqui é a trava de verdade)
  if (status === "no_show" && !canMarkNoShow(before.startsAt, now)) return fail("NO_SHOW_TOO_EARLY");
  // Concluir também só depois do início: um horário futuro "concluído" aparecia como "Pago no atendimento"
  if (status === "done" && !canConclude(before.startsAt, now)) return fail("DONE_TOO_EARLY");
  try {
    const returnFields =
      status === "done" ? { returnDueOn: await returnDueFor(tx, id) } : { returnDueOn: null, returnSkippedAt: null };
    const rows = await tx.transaction((sp) =>
      sp
        .update(appointments)
        // Fechou o atendimento (cancelado, falta, concluído): resposta guardada da noite não sai mais
        .set({
          status,
          ...returnFields,
          // Qualquer mudança de status da dona é a decisão dela sobre um pedido do link que esperava o ok
          awaitingOwner: false,
          // Troca de status (da dona ou o Desfazer) tira o "Concluído pelo sistema"; a conclusão automática regrava depois
          autoDoneAt: null,
          ...(CLOSED.has(status) ? { pendingReply: null } : {}),
          // Aviso de cancelamento: só para horário futuro; qualquer outro status (Desfazer) cancela o aviso
          cancelNoticeAt:
            status === "cancelled" && notifyClient && before.startsAt > now
              ? new Date(now.getTime() + CANCEL_WAIT_MS)
              : null,
        })
        .where(eq(appointments.id, id))
        .returning({
          tenantId: appointments.tenantId,
          clientId: appointments.clientId,
          priceCents: appointments.priceCents,
          paymentMethod: appointments.paymentMethod,
        }),
    );
    const a = rows[0];
    if (!a) return fail("NOT_ALLOWED");
    // Presente de aniversário: cancelar/faltar devolve; voltar pega de volta se ainda estiver livre
    await syncGiftWithStatus(tx, id, status);
    // Saiu de concluído (reabrir, cancelar, faltou): o uso do salão volta para o estoque, uma vez só
    if (before.status === "done" && status !== "done") await undoConsumption(tx, a.tenantId, id, createdBy ?? null);
    // Cancelar/faltar: o pago vira crédito (ou o sinal fica); voltar desfaz
    const settle = () =>
      settleStatusChange(
        tx,
        { id, tenantId: a.tenantId, clientId: a.clientId, startsAt: before.startsAt, priceCents: a.priceCents },
        before.status,
        status,
        now,
        createdBy,
      );
    // De cancelado/falta direto para concluído: o crédito, o sinal retido e a sessão voltam ao atendimento antes da
    // conta do que falta. Na outra ordem o mesmo dinheiro contaria duas vezes
    const reopenedAsDone = status === "done" && (before.status === "cancelled" || before.status === "no_show");
    if (reopenedAsDone) await settle();
    // Carteira: concluir dá baixa no que faltava (pago no atendimento); sair de concluído anula essa baixa
    if (status === "done") {
      const rest = a.priceCents - (await appointmentPaidCents(tx, id));
      if (rest > 0)
        await recordPayment(tx, {
          tenantId: a.tenantId,
          clientId: a.clientId,
          appointmentId: id,
          amountCents: rest,
          method: a.paymentMethod,
          reason: AUTO_DONE_REASON,
          occurredAt: paidAt,
        });
    } else await reverseAppointmentPayments(tx, id, createdBy, { onlyAuto: true, reason: "Saiu de concluído" });
    const wallet = reopenedAsDone ? null : await settle();
    return ok({ wallet });
  } catch (e) {
    if (pgCode(e) === "23P01") return fail("SLOT_TAKEN");
    throw e;
  }
}

/**
 * Marca o pagamento da cliente: tudo, só o sinal (`amountCents` menor que o total) ou nada (null = a pagar).
 * Não mexe no status nem no valor. Cancelado não aceita marcação nova.
 * No extrato: subir o valor (sinal → tudo) grava só a diferença; baixar, desmarcar ou trocar a forma anula os
 * pagamentos que valiam e grava o novo. Nada é apagado.
 */
export async function setPayment(
  tx: Tx,
  id: string,
  payment: PaymentInput | null,
  createdBy?: string | null,
): Promise<ActionResult> {
  const [a] = await tx
    .select({
      tenantId: appointments.tenantId,
      clientId: appointments.clientId,
      priceCents: appointments.priceCents,
      status: appointments.status,
      paidAt: appointments.paidAt,
      paymentMethod: appointments.paymentMethod,
      paidBy: appointments.paidBy,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  // Cancelado/faltou: o pago já foi acertado (crédito ou sinal retido); mexer aqui bagunçaria a carteira
  if (!a || a.status === "cancelled" || a.status === "no_show") return fail("NOT_ALLOWED");

  const current = await livePaidCents(tx, id);
  // Parte paga com crédito da cliente fica; o pagamento em dinheiro só cobre o resto
  const credit = Math.max(0, (await appointmentPaidCents(tx, id)) - current);
  const wanted = payment ? Math.min(a.priceCents, payment.amountCents ?? a.priceCents) : 0;
  const target = Math.max(0, wanted - credit);
  // "Recebido por" mudou: anula e grava de novo na conta certa
  const sameMethod =
    !payment ||
    ((payment.method === null || payment.method === a.paymentMethod) &&
      (!payment.payee || payment.payee === (await moneyPayee(tx, id, current))));
  // Subiu (sinal → tudo): só a diferença, na forma escolhida agora (sinal no Pix e o resto em dinheiro, por ex.)
  if (payment && target > current) {
    await recordPayment(tx, {
      tenantId: a.tenantId,
      clientId: a.clientId,
      appointmentId: id,
      amountCents: target - current,
      method: payment.method,
      payee: payment.payee,
      createdBy,
    });
  } else if (target < current || !sameMethod) {
    // Quem recebeu continua dono do dinheiro: corrigir a forma ou o valor não muda o caixa de ninguém
    const before = await livePayments(tx, id);
    await reverseAppointmentPayments(tx, id, createdBy);
    if (payment) {
      const parts =
        target === current ? before : [{ amountCents: target, createdBy: a.paidBy ?? before[0]?.createdBy ?? createdBy }];
      for (const part of parts)
        await recordPayment(tx, {
          tenantId: a.tenantId,
          clientId: a.clientId,
          appointmentId: id,
          amountCents: part.amountCents,
          method: payment.method,
          payee: payment.payee,
          createdBy: part.createdBy,
        });
    }
  }
  const full = payment !== null && wanted >= a.priceCents;
  await tx
    .update(appointments)
    .set({
      paidAt: full ? (a.paidAt ?? new Date()) : null,
      paymentMethod: full ? (payment.method ?? a.paymentMethod) : null,
      // Quem marcou primeiro fica: trocar a forma depois não muda o caixa de ninguém
      paidBy: full ? (a.paidAt ? a.paidBy : (createdBy ?? null)) : null,
    })
    .where(eq(appointments.id, id));
  return ok();
}

/**
 * Pedido à cliente depois de mudar o total (valores = o que ela deve, já sem a sessão do pacote).
 * Pedido total ainda não pago continua 100% (acompanha o novo total); já pago fica como está, só sai se o novo total
 * ficou abaixo dele. Sinal parcial que o novo total alcançou é limpo.
 */
function depositAfterEdit(requested: number | null, oldOwed: number, newOwed: number, paid: number) {
  if (!requested) return {};
  if (isFullRequest(requested, oldOwed)) {
    if (paid < requested) return newOwed > 0 ? { depositRequestedCents: newOwed } : { depositRequestedCents: null };
    return requested > newOwed ? { depositRequestedCents: null } : {};
  }
  return requested >= newOwed ? { depositRequestedCents: null } : {};
}

/** O aviso de sinal recebido espera o Desfazer da folha de pagamento antes de poder sair (o worker manda). */
export const DEPOSIT_WAIT_MS = 15_000;

/** Sinal pedido e ainda não coberto pelo que já foi pago (crédito, sinal, pagamento). */
export async function depositPending(tx: Tx, id: string): Promise<boolean> {
  const [a] = await tx
    .select({ requested: appointments.depositRequestedCents, paid: paidCentsSql })
    .from(appointments)
    .where(eq(appointments.id, id));
  return !!a?.requested && a.paid < a.requested;
}

/**
 * Depois de mexer no pagamento. Se o sinal pedido acabou de ser coberto num horário futuro, o horário fica
 * confirmado (quem confirma é o sinal): com "Avisar a cliente" o worker confirma e manda o aviso depois do Desfazer;
 * sem aviso, confirma na hora. Qualquer outra mudança (inclusive o Desfazer) cancela o aviso pendente.
 */
export async function afterPaymentChange(
  tx: Tx,
  id: string,
  wasPending: boolean,
  notifyClient: boolean,
  now = new Date(),
): Promise<void> {
  const [a] = await tx
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      priceCents: appointments.priceCents,
      paidAt: appointments.paidAt,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  const stillPending = await depositPending(tx, id);
  // Pedido coberto por qualquer caminho: o link agendado e a reserva do link público perderam o sentido e não podem
  // segurar os lembretes
  const clearLink = stillPending ? {} : { depositLinkAt: null, publicHoldUntil: null };
  const covered =
    !!a &&
    wasPending &&
    !stillPending &&
    a.startsAt > now &&
    (a.status === "pending_confirmation" || a.status === "confirmed");
  // Pedido coberto que já paga o preço todo (link ou "Sinal recebido"; vale também para um pedido parcial que cobre
  // o preço, como o de sessão de pacote): o atendimento fica quitado, com a forma do último pagamento
  const settled =
    covered && !a.paidAt && a.priceCents > 0 && (await appointmentPaidCents(tx, id)) >= a.priceCents
      ? { paidAt: now, paymentMethod: await lastPaymentMethod(tx, id) }
      : {};
  if (covered && !notifyClient && a.status === "pending_confirmation") {
    await tx
      .update(appointments)
      .set({ status: "confirmed", awaitingOwner: false, depositNoticeAt: null, ...settled, ...clearLink })
      .where(eq(appointments.id, id));
    return;
  }
  await tx
    .update(appointments)
    .set({
      depositNoticeAt: covered && notifyClient ? new Date(now.getTime() + DEPOSIT_WAIT_MS) : null,
      ...settled,
      ...clearLink,
    })
    .where(eq(appointments.id, id));
}

/**
 * O horário mudou: tudo o que a cliente respondeu ou recebeu valia para o horário antigo. Volta a aguardar
 * confirmação e zera 1º e 2º aviso, "não respondeu", resposta, pedido de cancelar, conversa passada à dona e
 * resposta guardada da noite (que citaria a data velha). Usado ao editar, arrastar e ao mandar o aviso de remarcação.
 */
const CLOSED: ReadonlySet<Status> = new Set<Status>(["cancelled", "no_show", "done"]);

export const SCHEDULE_RESET = {
  status: "pending_confirmation" as const,
  reminderSentAt: null,
  replyAt: null,
  nudgeSentAt: null,
  noReplyAt: null,
  cancelAskedAt: null,
  linkRequestAt: null,
  aiRequestAt: null,
  aiHandoffAt: null,
  pendingReply: null,
  autoDoneAt: null,
  reschedulePrefDate: null,
  reschedulePrefTime: null,
  reschedulePrefPeriod: null,
  reschedulePrefAt: null,
};

/** Só conclui sozinho o que terminou nestes dias: o atraso antigo (antes da função existir) fica para a dona. */
export const AUTO_DONE_LOOKBACK_DAYS = 7;
const AUTO_DONE_OPEN: Status[] = ["pending_confirmation", "confirmed"];

/**
 * Conclui o que já terminou e ninguém fechou (aguardando ou confirmado), do jeito do "Concluir" da tela: baixa do
 * que faltava (na data do fim), retorno, pacote. "Pediu para remarcar" fica para a dona. Nada sai no WhatsApp.
 * Roda no worker (5 min) e ao abrir a agenda; `skip locked` evita que os dois concluam o mesmo atendimento.
 */
export async function autoConcludePast(tx: Tx, now: Date = new Date()): Promise<number> {
  const since = new Date(now.getTime() - AUTO_DONE_LOOKBACK_DAYS * 86_400_000);
  const due = await tx
    .select({ id: appointments.id, endsAt: appointments.endsAt })
    .from(appointments)
    .where(
      and(
        inArray(appointments.status, AUTO_DONE_OPEN),
        // Pedido do link que a dona nunca aprovou não vira "Concluído pelo sistema" (com baixa de pagamento)
        eq(appointments.awaitingOwner, false),
        lt(appointments.endsAt, now),
        gte(appointments.endsAt, since),
      ),
    )
    .for("update", { skipLocked: true });
  let done = 0;
  for (const a of due) {
    const r = await setStatus(tx, a.id, "done", now, null, false, a.endsAt);
    if (!r.ok) continue;
    await tx.update(appointments).set({ autoDoneAt: now }).where(eq(appointments.id, a.id));
    done++;
  }
  return done;
}

const MOVABLE: Status[] = ["pending_confirmation", "confirmed", "reschedule_requested"];

/**
 * Link do sinal agendado e horário novo: se o dia do link deixou de ser antes do dia do horário, o envio agendado não
 * vale mais (a tela avisa e a dona manda pelo cartão quando quiser). Devolve o que gravar e se limpou.
 */
function linkAfterMove(linkAt: Date | null, startsAt: Date): { set: { depositLinkAt?: null }; cleared: boolean } {
  const cleared = !!linkAt && !linkScheduleStillValid(linkAt, startsAt);
  return { set: cleared ? { depositLinkAt: null } : {}, cleared };
}

/**
 * Muda começo e fim de um atendimento (arrastar na agenda). Com o aviso esperando o Desfazer ("later"), o estado das
 * mensagens só é zerado quando o aviso sai (`sendRescheduleNotice`): arrastar e desfazer não mexe em nada. Só mudar a
 * duração também não.
 */
export async function moveAppointment(
  tx: Tx,
  tenantId: string,
  id: string,
  startsAt: Date,
  endsAt: Date,
  notice: RescheduleNotice = "later",
  replace?: ReplaceReserved,
  /** Passa o atendimento para outra profissional (arraste entre colunas); a action confere quem pode. */
  professionalId?: string,
): Promise<ActionResult<{ moved: boolean; linkCleared: boolean }>> {
  return replace
    ? inSavepoint(tx, (sp) => moveAppointmentIn(sp, tenantId, id, startsAt, endsAt, notice, replace, professionalId))
    : moveAppointmentIn(tx, tenantId, id, startsAt, endsAt, notice, undefined, professionalId);
}

async function moveAppointmentIn(
  tx: Tx,
  tenantId: string,
  id: string,
  startsAt: Date,
  endsAt: Date,
  notice: RescheduleNotice,
  replace?: ReplaceReserved,
  professionalId?: string,
): Promise<ActionResult<{ moved: boolean; linkCleared: boolean }>> {
  await lockTenant(tx, tenantId);
  const [before] = await tx
    .select({
      startsAt: appointments.startsAt,
      blockedUntil: appointments.blockedUntil,
      professionalId: appointments.professionalId,
      status: appointments.status,
      bufferMin: appointments.bufferMin,
      linkAt: appointments.depositLinkAt,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  // Só pendente, confirmado ou "pediu remarcar" se mexe: concluído/faltou/cancelado já têm baixa e retorno
  if (!before || !MOVABLE.includes(before.status)) return fail("NOT_ALLOWED");
  const link = linkAfterMove(before.linkAt, startsAt);
  // O intervalo depois do atendimento (bufferMin) também não pode encostar num bloqueio
  const blockedUntil = new Date(endsAt.getTime() + before.bufferMin * 60_000);
  const who = professionalId ?? before.professionalId;
  const moved = before.startsAt.getTime() !== startsAt.getTime();
  const held = !moved && who === before.professionalId ? heldSpan(before) : undefined;
  if (await overlapsBlock(tx, who, startsAt, blockedUntil, held)) return fail("SLOT_TAKEN", "time");
  const claim = await claimReservedSlot(tx, {
    startsAt,
    blockedUntil,
    ignoreId: id,
    replace,
    createdBy: null,
    professionalId: who,
  });
  if (!claim.ok) return claim;
  try {
    const rows = await tx.transaction((sp) =>
      sp
        .update(appointments)
        .set({
          startsAt,
          endsAt,
          ...(professionalId ? { professionalId } : {}),
          ...(moved ? { ...(notice === "later" ? {} : SCHEDULE_RESET), ...noticeFields(notice, startsAt) } : {}),
          ...link.set,
        })
        .where(and(eq(appointments.id, id), inArray(appointments.status, MOVABLE)))
        .returning({ id: appointments.id }),
    );
    // As opções oferecidas à cliente eram para o horário antigo
    if (moved && rows.length) await replaceOpenOffers(tx, id);
    return rows.length ? ok({ moved, linkCleared: link.cleared }) : fail("NOT_ALLOWED");
  } catch (e) {
    if (pgCode(e) === "23P01") return fail("SLOT_TAKEN", "time");
    throw e;
  }
}

/** Arraste: o aviso espera o Desfazer (6 s) antes de sair; a tela manda logo depois, o worker é a rede de segurança. */
export const NOTICE_UNDO_MS = 8_000;

/**
 * Aviso à cliente ao remarcar: "now" sai já (folha Remarcar), "later" espera o Desfazer (arraste),
 * "skip" = a dona preferiu não avisar (o horário novo passa a ser o que a cliente conhece).
 */
export type RescheduleNotice = "now" | "later" | "skip";

function noticeFields(notice: RescheduleNotice, startsAt: Date) {
  if (notice === "skip") return { rescheduleNoticeAt: null, notifiedStartsAt: startsAt };
  return {
    rescheduleNoticeAt: notice === "now" ? new Date() : new Date(Date.now() + NOTICE_UNDO_MS),
    // O horário que a cliente conhecia antes da 1ª remarcação (agendamentos antigos não têm a coluna preenchida)
    notifiedStartsAt: sql`coalesce(${appointments.notifiedStartsAt}, ${appointments.startsAt})`,
  };
}

/**
 * Edita o atendimento: outro dia/horário e/ou outro serviço (que traz a própria duração e valor).
 * Se o horário mudou, volta a "aguardando confirmação" e limpa lembrete e resposta: a cliente
 * recebe um lembrete novo, do horário novo. Só trocar o serviço mantém o status.
 */
export async function editAppointment(
  tx: Tx,
  tenantId: string,
  id: string,
  input: { date: string; time: string; serviceId: string; single?: boolean },
  notice: RescheduleNotice = "now",
  replace?: ReplaceReserved,
): Promise<ActionResult<{ moved: boolean; linkCleared: boolean }>> {
  return replace
    ? inSavepoint(tx, (sp) => editAppointmentIn(sp, tenantId, id, input, notice, replace))
    : editAppointmentIn(tx, tenantId, id, input, notice);
}

async function editAppointmentIn(
  tx: Tx,
  tenantId: string,
  id: string,
  input: { date: string; time: string; serviceId: string; single?: boolean },
  notice: RescheduleNotice,
  replace?: ReplaceReserved,
): Promise<ActionResult<{ moved: boolean; linkCleared: boolean }>> {
  const [a] = await tx
    .select({
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      blockedUntil: appointments.blockedUntil,
      bufferMin: appointments.bufferMin,
      serviceId: appointments.serviceId,
      priceCents: appointments.priceCents,
      extraCents: appointments.extraCents,
      status: appointments.status,
      professionalId: appointments.professionalId,
      linkAt: appointments.depositLinkAt,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  if (!a) return fail("NOT_ALLOWED");
  let durationMs = a.endsAt.getTime() - a.startsAt.getTime();
  let priceCents = a.priceCents;
  let newService: { id: string; priceCents: number; durationMin: number; bufferMin: number } | null = null;
  // single: o atendimento tinha vários serviços e a pessoa escolheu um só (mesmo que seja o principal)
  if (input.serviceId !== a.serviceId || input.single) {
    const [svc] = await tx.select().from(services).where(eq(services.id, input.serviceId));
    if (!svc || !svc.active || !svc.bookable) return fail("VALIDATION", "serviceId");
    durationMs = svc.durationMin * 60_000;
    // o extra é do atendimento (não do serviço): continua somado
    priceCents = svc.priceCents + a.extraCents;
    newService = svc;
  }
  const startsAt = toInstant(input.date, input.time);
  const endsAt = new Date(startsAt.getTime() + durationMs);
  const moved = startsAt.getTime() !== a.startsAt.getTime();
  const link = linkAfterMove(a.linkAt, startsAt);
  await lockTenant(tx, tenantId);
  if (await overlapsBlock(tx, a.professionalId, startsAt, endsAt, moved ? undefined : heldSpan(a)))
    return fail("SLOT_TAKEN", "time");
  const claim = await claimReservedSlot(tx, {
    startsAt,
    blockedUntil: new Date(endsAt.getTime() + (newService ?? a).bufferMin * 60_000),
    ignoreId: id,
    replace,
    createdBy: null,
    professionalId: a.professionalId,
  });
  if (!claim.ok) return claim;
  try {
    await tx.transaction((sp) =>
      sp
        .update(appointments)
        .set({
          startsAt,
          endsAt,
          serviceId: input.serviceId,
          priceCents,
          // Trocar o serviço volta para um serviço só, com o valor cheio dele
          ...(newService
            ? {
                bufferMin: newService.bufferMin,
                discountKind: null,
                discountValue: null,
                discountCents: 0,
                // sem o desconto, a vaga da promoção volta
                promotionId: null,
              }
            : {}),
          ...(moved ? { ...SCHEDULE_RESET, ...noticeFields(notice, startsAt) } : {}),
          ...link.set,
          // Remarcar um concluído ("Trocar status"): o retorno marcado ao concluir não vale mais
          ...(moved && a.status === "done" ? { returnDueOn: null, returnSkippedAt: null } : {}),
        })
        .where(eq(appointments.id, id)),
    );
    if (moved) await replaceOpenOffers(tx, id);
    // ...e a baixa automática do concluir é anulada, como em qualquer saída de concluído
    if (moved && a.status === "done")
      await reverseAppointmentPayments(tx, id, null, { onlyAuto: true, reason: "Saiu de concluído" });
    if (newService) await writeServices(tx, tenantId, id, [newService]);
    return ok({ moved, linkCleared: link.cleared });
  } catch (e) {
    if (pgCode(e) === "23P01") return fail("SLOT_TAKEN", "time");
    throw e;
  }
}

/** O que a folha "Editar" precisa para abrir preenchida (e saber o que está travado). */
export async function loadDetails(tx: Tx, id: string) {
  const [a] = await tx
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      clientId: appointments.clientId,
      clientName: clients.name,
      serviceId: appointments.serviceId,
      priceCents: appointments.priceCents,
      discountKind: appointments.discountKind,
      discountValue: appointments.discountValue,
      discountCents: appointments.discountCents,
      extraCents: appointments.extraCents,
      extraLabel: appointments.extraLabel,
      notes: appointments.notes,
      paidAt: appointments.paidAt,
      paidCents: paidCentsSql,
      packaged: sql<boolean>`${appointments.clientPackageId} is not null`,
      promotionId: appointments.promotionId,
      catalogMin: sql<number | null>`(select sum(x.duration_min) from appointment_services x where x.appointment_id = ${appointments.id})`.mapWith(
        (v) => (v == null ? null : Number(v)),
      ),
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(eq(appointments.id, id));
  if (!a) return null;
  const parts = await tx
    .select({
      id: appointmentServices.serviceId,
      name: services.name,
      priceCents: appointmentServices.priceCents,
      durationMin: appointmentServices.durationMin,
    })
    .from(appointmentServices)
    .innerJoin(services, eq(services.id, appointmentServices.serviceId))
    .where(eq(appointmentServices.appointmentId, id))
    .orderBy(asc(appointmentServices.position));
  // Agendamentos antigos não têm a lista: vale o serviço principal
  const current = parts.length
    ? parts
    : await tx
        .select({ id: services.id, name: services.name, priceCents: services.priceCents, durationMin: services.durationMin })
        .from(services)
        .where(eq(services.id, a.serviceId));
  return {
    clientId: a.clientId,
    clientName: a.clientName,
    currentServices: current,
    /** Cliente travada: pacote ou concluído (pagamento não trava: vira crédito da antiga) */
    clientLocked: a.packaged || a.status === "done",
    servicesLocked: a.packaged,
    status: a.status as Status,
    durationMin: Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60_000),
    catalogMin: a.catalogMin,
    subtotalCents: servicesSubtotal(a),
    priceCents: a.priceCents,
    discount: a.discountKind && a.discountValue != null ? { kind: a.discountKind as Discount["kind"], value: a.discountValue } : null,
    discountCents: a.discountCents,
    extraCents: a.extraCents,
    extraLabel: a.extraLabel,
    notes: a.notes,
    paid: a.paidAt !== null,
    paidCents: a.paidCents,
    packaged: a.packaged,
    promotion: a.promotionId !== null,
  };
}

export type DetailsInput = {
  /** Duração em minutos (múltiplo de 15); muda só o término. */
  durationMin: number;
  discount: Discount | null;
  extra: { cents: number; label: string | null } | null;
  notes: string | null;
  /** Outra cliente (sem pagamento no extrato e fora de pacote). Sem = a mesma. */
  clientId?: string;
  /** Outros serviços, na ordem (1 a 5); trazem preço e duração atuais do catálogo. Sem = os mesmos. */
  serviceIds?: string[];
  /** Novo início (dia/horário). Sem = o mesmo. Concluído não muda de horário por aqui (é do Remarcar). */
  startsAt?: Date;
};

/**
 * Edita os detalhes (dia/horário, duração, desconto, valor adicional, observação). Não manda WhatsApp daqui: mudou o
 * início com `notice` "now", fica o aviso de remarcação pendente para a ação mandar. Devolve `endsMoved` para a tela saber se
 * vale atualizar o Google (o fim aparece no evento; valor e observação não).
 */
export async function editDetails(
  tx: Tx,
  tenantId: string,
  id: string,
  input: DetailsInput,
  /** Mudou o início: "now" = a dona escolheu avisar (aviso de remarcação pendente); "skip" = não avisa. */
  notice: RescheduleNotice = "skip",
  /** refundNow: o crédito que sobrar já sai como devolução (a dona escolheu "Devolver agora") */
  opts: { refundNow?: boolean; createdBy?: string | null; replace?: ReplaceReserved } = {},
): Promise<EditedDetails> {
  return opts.replace
    ? inSavepoint(tx, (sp) => editDetailsIn(sp, tenantId, id, input, notice, opts))
    : editDetailsIn(tx, tenantId, id, input, notice, opts);
}

type EditedDetails = ActionResult<{
    endsMoved: boolean;
    priceCents: number;
    clientChanged: boolean;
    servicesChanged: boolean;
    moved: boolean;
    /** Subiu o valor num atendimento acertado: "receive" = entrou no caixa (concluído); "unmark" = saiu de Pago */
    raised: { effect: "receive" | "unmark"; cents: number } | null;
    /** O dia do envio agendado do link deixou de ser véspera do horário novo: o agendamento foi limpo */
    linkCleared: boolean;
    /** O que sobrou do pago virou crédito da cliente (a antiga, se trocou); `refunded` = já devolvido */
    credited: { cents: number; clientId: string; refunded: boolean } | null;
  }>;

async function editDetailsIn(
  tx: Tx,
  tenantId: string,
  id: string,
  input: DetailsInput,
  notice: RescheduleNotice,
  opts: { refundNow?: boolean; createdBy?: string | null; replace?: ReplaceReserved },
): Promise<EditedDetails> {
  const [a] = await tx
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      blockedUntil: appointments.blockedUntil,
      bufferMin: appointments.bufferMin,
      clientId: appointments.clientId,
      serviceId: appointments.serviceId,
      priceCents: appointments.priceCents,
      discountKind: appointments.discountKind,
      discountValue: appointments.discountValue,
      discountCents: appointments.discountCents,
      extraCents: appointments.extraCents,
      paidAt: appointments.paidAt,
      paymentMethod: appointments.paymentMethod,
      paidCents: paidCentsSql,
      coverCents: sql<number>`${sessionCoverOf(sql`${appointments.id}`)}`.mapWith(Number),
      packaged: sql<boolean>`${appointments.clientPackageId} is not null`,
      depositRequestedCents: appointments.depositRequestedCents,
      professionalId: appointments.professionalId,
      linkAt: appointments.depositLinkAt,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  if (!a) return fail("NOT_FOUND");
  if (!canEditDetails(a.status)) return fail("NOT_ALLOWED");
  if (!isDuration(input.durationMin)) return fail("VALIDATION", "durationMin");
  const extraCents = input.extra && input.extra.cents > 0 ? input.extra.cents : 0;
  if (extraCents >= 10_000_000) return fail("VALIDATION", "extraValue");

  // Cliente: outra cliente do estúdio (a RLS já esconde as de outros estúdios)
  const clientChanged = !!input.clientId && input.clientId !== a.clientId;
  if (clientChanged) {
    const [cli] = await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, input.clientId!));
    if (!cli) return fail("VALIDATION", "clientId");
  }
  // Serviços: só conta como troca se a lista mudou (na ordem)
  const savedIds = (
    await tx
      .select({ id: appointmentServices.serviceId })
      .from(appointmentServices)
      .where(eq(appointmentServices.appointmentId, id))
      .orderBy(asc(appointmentServices.position))
  ).map((r) => r.id);
  const currentIds = savedIds.length ? savedIds : [a.serviceId];
  const wantIds = input.serviceIds?.length ? [...new Set(input.serviceIds)] : currentIds;
  if (wantIds.length > 5) return fail("VALIDATION", "serviceIds");
  const servicesChanged = !sameServices(wantIds, currentIds);
  const idLock = identityLock({
    packaged: a.packaged,
    status: a.status,
    changesClient: clientChanged,
    changesServices: servicesChanged,
  });
  if (idLock) return fail(idLock, clientChanged ? "clientId" : "serviceIds");
  const list = servicesChanged ? await bookableServices(tx, wantIds) : null;
  if (servicesChanged && !list) return fail("VALIDATION", "serviceIds");

  // Com pacote o desconto fica como está (a sessão já mexeu no valor)
  const sameDiscount =
    a.packaged ||
    ((input.discount?.kind ?? null) === a.discountKind && (input.discount?.value ?? null) === a.discountValue);
  const discount = a.packaged ? null : input.discount;
  // Serviços novos: o subtotal vem do catálogo de agora e o desconto é refeito sobre ele
  const subtotal = list ? list.reduce((c, x) => c + x.priceCents, 0) : null;
  const next = priceAfterEdit(a, { discount, extraCents }, a.packaged, subtotal);
  // Nada trava (01/12): o que sobrar do que já foi pago vira crédito.
  // Outra cliente: tudo o que a antiga pagou é dela; a nova começa sem pagamento.
  const { refundNow = false, createdBy = null } = opts;
  const moveOut = clientChanged && a.paidCents > 0;
  const credited = moveOut ? a.paidCents : clientChanged ? 0 : lowerCredit({ paidCents: a.paidCents, newPriceCents: next.priceCents });
  const effect = clientChanged
    ? null
    : raiseEffect({ status: a.status, paidAt: a.paidAt, oldPriceCents: a.priceCents, newPriceCents: next.priceCents });
  const startsAt = input.startsAt ?? a.startsAt;
  const moved = startsAt.getTime() !== a.startsAt.getTime();
  const link = linkAfterMove(a.linkAt, startsAt);
  if (moved && a.status === "done") return fail("NOT_ALLOWED", "time");
  const endsAt = new Date(startsAt.getTime() + input.durationMin * 60_000);
  const endsMoved = endsAt.getTime() !== a.endsAt.getTime();
  const bufferMin = list ? Math.max(...list.map((x) => x.bufferMin)) : a.bufferMin;
  if (moved || endsMoved || bufferMin !== a.bufferMin) {
    await lockTenant(tx, tenantId);
    const blockedUntil = new Date(endsAt.getTime() + bufferMin * 60_000);
    if (await overlapsBlock(tx, a.professionalId, startsAt, blockedUntil, moved ? undefined : heldSpan(a)))
      return fail("SLOT_TAKEN", moved ? "time" : "durationMin");
    const claim = await claimReservedSlot(tx, {
      startsAt,
      blockedUntil,
      ignoreId: id,
      replace: opts.replace,
      createdBy: opts.createdBy ?? null,
      field: moved ? "time" : "durationMin",
      professionalId: a.professionalId,
    });
    if (!claim.ok) return claim;
  }
  try {
    await tx.transaction(async (sp) => {
      await sp
        .update(appointments)
        .set({
          startsAt,
          endsAt,
          priceCents: next.priceCents,
          extraCents,
          extraLabel: extraCents ? input.extra?.label?.trim().slice(0, 60) || null : null,
          notes: input.notes?.trim().slice(0, 300) || null,
          ...(list ? { serviceId: list[0]!.id, bufferMin } : {}),
          // Desconto mexido à mão, ou serviços novos: a vaga da promoção volta
          ...(sameDiscount && !list
            ? {}
            : {
                discountKind: discount?.kind ?? null,
                discountValue: discount?.value ?? null,
                discountCents: next.discountCents,
                promotionId: null,
              }),
          // Outra cliente: ela ainda não recebeu nada. O lembrete sai no horário normal (nada é enviado agora)
          // e o aviso de remarcação pendente da cliente antiga não vale mais.
          // Mesma cliente, outro horário: como no Remarcar (volta a aguardar confirmação; aviso só se a dona escolheu)
          ...(moved && !clientChanged ? { ...SCHEDULE_RESET, ...noticeFields(notice, startsAt) } : {}),
          ...link.set,
          ...(clientChanged
            ? {
                clientId: input.clientId!,
                ...(a.status === "done" ? {} : SCHEDULE_RESET),
                rescheduleNoticeAt: null,
                notifiedStartsAt: startsAt,
              }
            : {}),
          // Pedido total ainda não pago acompanha o total novo (continua 100%); sinal parcial que o total alcançou é limpo
          ...depositAfterEdit(
            a.depositRequestedCents,
            owedCents(a.priceCents, a.coverCents),
            owedCents(next.priceCents, a.coverCents),
            a.paidCents,
          ),
          // Pago e o valor subiu: deixa de estar pago; o que ela pagou continua no extrato e o resto fica a receber
          ...(effect === "unmark" || moveOut ? { paidAt: null, paymentMethod: null, paidBy: null } : {}),
          // Baixou até o que ela já pagou (só o sinal, por exemplo): agora está pago
          ...(credited > 0 && !moveOut && !a.paidAt && next.priceCents > 0 ? { paidAt: new Date() } : {}),
        })
        .where(eq(appointments.id, id));
      if (moved && !clientChanged) await replaceOpenOffers(sp, id);
      if (list) await writeServices(sp, tenantId, id, list);
      if (credited > 0)
        await sp.insert(clientLedger).values({
          tenantId,
          clientId: a.clientId,
          appointmentId: id,
          kind: "credit_in",
          amountCents: credited,
          payee: await moneyPayee(sp, id, credited),
          reason: moveOut ? "Trocou o cliente do horário" : "Valor do atendimento baixou",
          createdBy,
        });
      // "Devolver agora": sai do crédito na hora, pela mesma forma em que ela pagou
      if (credited > 0 && refundNow) {
        const r = await refundCredit(sp, {
          tenantId,
          clientId: a.clientId,
          amountCents: credited,
          method: a.paymentMethod,
          createdBy,
          payee: await moneyPayee(sp, id, credited),
        });
        if (r !== "ok") throw new Error("refund_failed");
      }
    });
    let raised: { effect: "receive" | "unmark"; cents: number } | null = null;
    if (effect) {
      const rest = next.priceCents - (await appointmentPaidCents(tx, id));
      // Concluído = recebido: a diferença entra no caixa como a baixa de concluir (sair de concluído anula junto)
      if (effect === "receive" && rest > 0)
        await recordPayment(tx, {
          tenantId,
          clientId: clientChanged ? input.clientId! : a.clientId,
          appointmentId: id,
          amountCents: rest,
          method: a.paymentMethod,
          reason: AUTO_DONE_REASON,
        });
      raised = { effect, cents: Math.max(rest, 0) };
    }
    return ok({
      endsMoved,
      priceCents: next.priceCents,
      clientChanged,
      servicesChanged,
      moved,
      linkCleared: link.cleared,
      raised,
      credited: credited > 0 ? { cents: credited, clientId: a.clientId, refunded: refundNow } : null,
    });
  } catch (e) {
    if (pgCode(e) === "23P01") return fail("SLOT_TAKEN", moved ? "time" : "durationMin");
    throw e;
  }
}

/** Atendimentos do período; com `professionalId`, só os dela. */
export function listDay(tx: Tx, [from, to]: [Date, Date], professionalId?: string) {
  return tx
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      blockedUntil: appointments.blockedUntil,
      priceCents: appointments.priceCents,
      status: appointments.status,
      clientId: clients.id,
      clientName: clients.name,
      clientPhone: clients.phoneE164,
      clientOptedOut: sql<boolean>`${clients.optedOutAt} is not null`,
      serviceId: appointments.serviceId,
      serviceName: serviceLabel,
      serviceColor: services.color,
      professionalId: appointments.professionalId,
      /** Atendimento de quem aluga o espaço: o dinheiro é dela, não entra nos ganhos da dona (D1) */
      rentBond: sql<boolean>`coalesce((select ${professionals.bond} = 'rent' from ${professionals} where ${professionals.id} = ${appointments.professionalId}), false)`,
      discountKind: appointments.discountKind,
      discountValue: appointments.discountValue,
      discountCents: appointments.discountCents,
      extraCents: appointments.extraCents,
      extraLabel: appointments.extraLabel,
      notes: appointments.notes,
      paidAt: appointments.paidAt,
      paymentMethod: appointments.paymentMethod,
      paidCents: paidCentsSql,
      owedCents: owedCentsSql,
      depositRequestedCents: appointments.depositRequestedCents,
      autoDoneAt: appointments.autoDoneAt,
      cancelAskedAt: appointments.cancelAskedAt,
      session: sessionUseSql(appointments.id, appointments.clientPackageId, appointments.startsAt),
      // Só da série ativa: encerrado o horário fixo, o card volta a ser um horário comum
      fixedSlotId: fixedSlots.id,
      fixedWeekday: fixedSlots.weekday,
      fixedTime: fixedSlots.time,
      fixedEveryWeeks: fixedSlots.everyWeeks,
      serviceParts,
      stars: appointmentRatings.stars,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(fixedSlots, and(eq(fixedSlots.id, appointments.fixedSlotId), isNull(fixedSlots.endedAt)))
    .leftJoin(appointmentRatings, eq(appointmentRatings.appointmentId, appointments.id))
    .where(
      and(
        gte(appointments.startsAt, from),
        lt(appointments.startsAt, to),
        ne(appointments.status, "cancelled"),
        professionalId ? eq(appointments.professionalId, professionalId) : undefined,
      ),
    )
    .orderBy(asc(appointments.startsAt));
}

/**
 * Ganhos da dona (Painel, Agenda, Bolha): fora os atendimentos de quem aluga, cujo dinheiro é dela (D1).
 * Só para somar; a agenda continua mostrando todos. A profissional que aluga soma os próprios sem passar por aqui.
 */
export const ownerMoneyRows = <T extends { rentBond: boolean }>(rows: T[]): T[] => rows.filter((r) => !r.rentBond);

/** Previsto do dia: soma dos valores dos atendimentos que não foram cancelados nem faltaram. */
export const forecastCents = (rows: { priceCents: number; status: Status }[]) =>
  rows.filter((r) => r.status !== "no_show").reduce((sum, r) => sum + r.priceCents, 0);

/** Já recebido: só o que foi marcado como concluído. O que falta é o previsto menos isso. */
export const receivedCents = (rows: { priceCents: number; status: Status }[]) =>
  rows.filter((r) => r.status === "done").reduce((sum, r) => sum + r.priceCents, 0);
