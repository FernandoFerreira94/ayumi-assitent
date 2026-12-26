"use server";

import { and, count, desc, eq, inArray, isNotNull, max, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { getDb, withTenant, type Tx } from "@/db/client";
import { staffAuthor } from "@/db/author";
import { appointments, clients, messages, paymentsOnline, rescheduleOffers, professionals, services, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { mayEditAppointments } from "@/features/team/guard";
import { canAs } from "@/features/team/permissions";
import { suggestProfessional } from "./suggest-professional";
import { AGENDA_FILTER_COOKIE, bookingProfessionalId } from "@/features/team/agenda-scope";
import { loadAgendaScope, withWeeks } from "@/features/team/agenda-scope-server";
import { writableOrReadOnly } from "@/lib/writable";
import { livePaidCents, moneyPayee,  getWalletSettings, owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { syncAppointmentSafe } from "@/features/google/server";
import { sendBookingMessage, type BookingMessageResult } from "@/features/messaging/booking-send";
import { datePhrase } from "@/features/messaging/date-pref";
import { sendRescheduleOffer, type OfferSendResult } from "@/features/reschedule-offers/send";
import { effectiveEditNotice, sendConfirmedRescheduleNotice, sendRescheduleNotice } from "@/features/messaging/reschedule-send";
import type { RescheduleNoticeResult } from "@/features/messaging/reschedule-result";
import { loadWaTenant, messagingForTenant, waConnectedSql } from "@/features/messaging/provider";
import type { SyncResult } from "@/features/google/sync";
import { searchClients } from "@/features/clients/core";
import { scopeFor } from "@/features/clients/scope";
import { listBookable } from "@/features/services/core";
import { getHours } from "@/features/hours/core";
import { convertExternalBlock, listBlocks } from "@/features/blocks/core";
import { forceSyncExternalCalendars } from "@/features/blocks/external-sync";
import { parseLinkSchedule } from "@/features/payments/link-schedule";
import { dayRange, formatTime, isDateStr, toInstant, todayStr } from "@/lib/dates";
import { freeSlots, weekdayOf, type Day } from "@/features/hours/slots";
import type { Outcome } from "@/features/wallet/rules";
import {
  afterPaymentChange,
  depositPending,
  editAppointment,
  type RescheduleNotice,
  editDetails,
  insertAppointment,
  loadDetails,
  listDay,
  moveAppointment,
  serviceLabel,
  setPayment,
  setStatus,
} from "./core";
import { PAYMENT_METHODS, parsePayment } from "./payment";
import { dayVersion } from "./version";
import { acceptsAsked, isPastMove } from "./reschedule-rules";
import { clampOpenDepositCharge } from "@/features/payments/charges";
import { bookingOptions, serviceOptionsByPro, type BookingOptions } from "./options";
import { bookableFor, teamServices } from "@/features/services/team-core";
import { candidateDays, pickRescheduleOptions, type SlotOption } from "./reschedule-options";
import type { DatePref } from "@/features/messaging/date-pref";
import { parseDiscount, parseExtraCents, stripThousands } from "./pricing";
import { firstConflict, isDuration, parseDurationField } from "./duration";
import { appointmentInput, STATUSES } from "./schema";
import { isFullRequest, isReserved } from "./reservation";
import { reservedSlots, type ReservedSlot } from "./reserved-slots";
import { firstName } from "@/lib/names";
import { parsePackageSale } from "@/features/wallet/package-sale";
import { sellWithBooking } from "@/features/wallet/book-sale";
import { maySellPackage } from "@/features/wallet/offer-actor";
import { relinkOnRenew } from "@/features/fixed-slots/core";
import { lerHorario, mesmoHorario, seloDe } from "@/features/conferencia/server";
import { sendPackageLinkNow, type PackageLinkOutcome } from "@/features/payments/package-link";

class RollbackWith extends Error {
  constructor(public readonly result: ActionResult<never>) {
    super("rollback");
  }
}

/** Opções da folha aberta pelo "Novo" do nav, que pode estar em qualquer tela. */
export async function loadBookingOptions(): Promise<ActionResult<BookingOptions>> {
  const me = await requireTenant();
  try {
    // Com 2+ profissionais, cada opção leva o expediente dela (o aviso de fora usa o de quem atende)
    const scope = await withWeeks(me.tenantId, await loadAgendaScope(me));
    const [clients, services, hours, wallet, byPro] = await withTenant(
      me.tenantId,
      async (tx) =>
        [
          // Profissional: só as clientes dela; cliente de fora ela acha pelo telefone completo (searchBookingClients)
          await searchClients(tx, "", await scopeFor(tx, me)),
          await listBookable(tx),
          await getHours(tx, scope.defaultId),
          await getWalletSettings(tx),
          await teamServices(tx, [...new Set([...scope.choices.map((c) => c.id), ...(scope.defaultId ? [scope.defaultId] : [])])]),
        ] as const,
    );
    return ok({
      ...bookingOptions(clients, services),
      servicesByPro: serviceOptionsByPro(byPro),
      week: hours,
      depositPct: wallet.depositPct,
      professionals: scope.choices,
      professionalId: scope.defaultId,
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Busca do agendar. Para a profissional, além das clientes dela, o telefone completo (DDD + número) acha a cliente
 * de outra profissional, com `outsideScope` e só nome e telefone, para ela poder marcar (§5). Dona e gerente: todas.
 */
export async function searchBookingClients(
  q: string,
): Promise<ActionResult<(BookingOptions["clients"][number] & { outsideScope?: true })[]>> {
  const me = await requireTenant();
  if (typeof q !== "string" || q.length > 100) return fail("VALIDATION");
  try {
    const rows = await withTenant(me.tenantId, async (tx) => searchClients(tx, q, await scopeFor(tx, me)));
    const options = bookingOptions(rows, []).clients;
    return ok(options.map((o, i) => (rows[i]!.outsideScope ? { ...o, outsideScope: true as const } : o)));
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Horários livres do dia para os serviços escolhidos (passo "Quando?" do agendar): soma das durações + o maior
 * intervalo, mesma conta do agendar. `closed` = dia sem expediente. `durationMin` = duração ajustada no
 * "Tudo certo?" (no lugar da soma do catálogo).
 */
export async function bookingSlots(
  date: string,
  serviceIds: string[],
  durationMin?: number | null,
  professionalId?: string | null,
): Promise<ActionResult<{ slots: string[]; reserved: ReservedSlot[]; closed: boolean }>> {
  const me = await requireTenant();
  const ids = z.array(z.string().uuid()).min(1).max(5).safeParse(serviceIds);
  if (!isDateStr(date) || !ids.success) return fail("VALIDATION");
  if (durationMin != null && !isDuration(durationMin)) return fail("VALIDATION");
  try {
    // Agenda de quem vai atender (com uma profissional só: o salão todo, como sempre)
    const prof = bookingProfessionalId(await loadAgendaScope(me), professionalId);
    return ok(
      await withTenant(me.tenantId, async (tx) => {
        const list = (await bookableFor(tx, prof)).filter((s) => ids.data.includes(s.id));
        const week = await getHours(tx, prof);
        const day = week[weekdayOf(date)];
        if (!list.length || !day) return { slots: [], reserved: [], closed: !day };
        const length = durationMin ?? list.reduce((n, s) => n + s.durationMin, 0);
        const withBuffer = length + Math.max(...list.map((s) => s.bufferMin));
        const range = dayRange(date);
        const [appts, blks] = await Promise.all([listDay(tx, range, prof), listBlocks(tx, range, prof)]);
        const now = new Date();
        // Reserva (sinal pedido e não pago) segura o horário, mas a dona pode trocar: vai separada dos ocupados
        const isHold = (x: (typeof appts)[number]) => isReserved(x, now);
        const toBusy = (x: (typeof appts)[number]) => ({ startsAt: x.startsAt, endsAt: x.blockedUntil });
        const busy = [...appts.filter((x) => !isHold(x)).map(toBusy), ...blks];
        const reserved = appts.filter(isHold).map((x) => ({ ...toBusy(x), id: x.id }));
        const grid = { date, day, durationMin: withBuffer, stepMin: 15, notBefore: date === todayStr(now) ? now : undefined };
        const slots = freeSlots({ ...grid, busy: [...busy, ...reserved] });
        return { slots, reserved: reservedSlots({ ...grid, busy, reserved }), closed: false };
      }),
    );
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Passo "Quem vai atender?": a sugerida pelo histórico da cliente e o primeiro horário livre de hoje de cada uma
 * (30 min, a menor duração que vale mostrar antes de saber o serviço).
 */
export async function bookingProfessionalHint(
  clientId: string,
): Promise<ActionResult<{ suggestedId: string | null; nextFree: Record<string, string | null> }>> {
  const me = await requireTenant();
  if (!z.string().uuid().safeParse(clientId).success) return fail("VALIDATION");
  try {
    const ids = (await loadAgendaScope(me)).choices.map((c) => c.id);
    return ok(
      await withTenant(me.tenantId, async (tx) => {
        const now = new Date();
        const date = todayStr(now);
        const range = dayRange(date);
        const nextFree: Record<string, string | null> = {};
        for (const id of ids) {
          const day = (await getHours(tx, id))[weekdayOf(date)];
          nextFree[id] = null;
          if (!day) continue;
          const appts = await listDay(tx, range, id);
          const busy = [
            ...appts.map((x) => ({ startsAt: x.startsAt, endsAt: x.blockedUntil })),
            ...(await listBlocks(tx, range, id)),
          ];
          nextFree[id] = freeSlots({ date, day, durationMin: 30, stepMin: 15, notBefore: now, busy })[0] ?? null;
        }
        return { suggestedId: await suggestProfessional(tx, clientId, ids), nextFree };
      }),
    );
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Pedido de remarcar: o que a cliente disse que prefere (dia/horário/período) e até 4 horários livres perto disso,
 * tentando manter o horário já agendado. O próprio atendimento não conta como ocupado.
 */
/** O que o card do pedido de remarcar mostra: o dia pedido, horários livres e o que a cliente escreveu depois. */
export type RescheduleOptionsData = {
  pref: DatePref | null;
  options: SlotOption[];
  durationMin: number;
  /** Quem atende; só em conta com 2+ ativos e para quem vê a equipe */
  professional?: string;
  /** Expediente de quem atende, para os avisos de pausa e de fora no resumo */
  week?: Day[];
  /** Mensagens da cliente desde o pedido; `phrase` = trecho do dia/horário entendido (índices do `body`) */
  messages: { body: string; at: Date; phrase: [number, number] | null }[];
  /** Oferta de horários mais recente: aberta, escolhida ou recusada ("nenhum desses") pela cliente; null = nenhuma */
  offer: { status: "open" | "chosen" | "declined"; at: Date; chosen: { date: string; time: string } | null } | null;
};

export async function loadRescheduleOptions(
  id: string,
): Promise<ActionResult<RescheduleOptionsData>> {
  const me = await requireTenant();
  const { tenantId } = me;
  if (!z.string().uuid().safeParse(id).success) return fail("VALIDATION");
  try {
    // Mesma regra do agendar: nomes só com 2+ ativos, e nunca para quem só vê a própria agenda
    const { choices } = await loadAgendaScope(me);
    const res = await withTenant(tenantId, async (tx) => {
      const [a] = await tx
        .select({
          professionalId: appointments.professionalId,
          startsAt: appointments.startsAt,
          endsAt: appointments.endsAt,
          blockedUntil: appointments.blockedUntil,
          date: appointments.reschedulePrefDate,
          time: appointments.reschedulePrefTime,
          period: appointments.reschedulePrefPeriod,
          replyAt: appointments.replyAt,
        })
        .from(appointments)
        .where(eq(appointments.id, id));
      if (!a) return null;
      const now = new Date();
      const today = todayStr(now);
      const sent = a.replyAt
        ? await tx
            .select({ body: messages.body, at: messages.createdAt })
            .from(messages)
            .where(
              and(
                eq(messages.appointmentId, id),
                eq(messages.direction, "in"),
                sql`${messages.createdAt} >= ${a.replyAt.toISOString()}::timestamptz - interval '1 minute'`,
              ),
            )
            .orderBy(messages.createdAt)
            .limit(10)
        : [];
      const thread = sent.map((m) => ({ ...m, phrase: datePhrase(m.body, today) }));
      const [o] = await tx
        .select({
          status: rescheduleOffers.status,
          at: rescheduleOffers.questionAt,
          slots: rescheduleOffers.slots,
          chosenIndex: rescheduleOffers.chosenIndex,
        })
        .from(rescheduleOffers)
        .where(
          and(eq(rescheduleOffers.appointmentId, id), inArray(rescheduleOffers.status, ["open", "chosen", "declined"])),
        )
        .orderBy(desc(rescheduleOffers.createdAt))
        .limit(1);
      const picked = o?.chosenIndex != null ? o.slots[o.chosenIndex] : null;
      const offer: RescheduleOptionsData["offer"] = o
        ? {
            status: o.status as "open" | "chosen" | "declined",
            at: o.at,
            chosen: picked
              ? { date: todayStr(new Date(picked.startsAt)), time: formatTime(new Date(picked.startsAt)) }
              : null,
          }
        : null;
      const pref: DatePref | null =
        a.date || a.time || a.period ? { date: a.date, time: a.time, period: a.period } : null;
      const original = { date: todayStr(a.startsAt), time: formatTime(a.startsAt) };
      const durationMin = Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60_000);
      const withBuffer = Math.max(durationMin, Math.round((a.blockedUntil.getTime() - a.startsAt.getTime()) / 60_000));
      // Expediente e ocupação de quem atende: a janela livre é a dela, não a do salão
      const prof = a.professionalId;
      const week = await getHours(tx, prof);
      // Login de profissional não recebe nada de um horário que não é dela
      const shown = {
        professional: choices.find((c) => c.id === prof)?.label,
        week: me.role === "professional" && me.professionalId !== prof ? undefined : week,
      };
      const dates = candidateDays(pref?.date ?? original.date, today);
      if (!dates.length) return { pref, options: [], durationMin, ...shown, messages: thread, offer };
      // Uma leitura para a janela toda: a conta de ocupado já ignora o que não cruza o horário
      const range: [Date, Date] = [dayRange(dates[0])[0], dayRange(dates[dates.length - 1])[1]];
      const [appts, blks] = await Promise.all([listDay(tx, range, prof), listBlocks(tx, range, prof)]);
      const busy = [
        ...appts.filter((x) => x.id !== id).map((x) => ({ startsAt: x.startsAt, endsAt: x.blockedUntil })),
        ...blks,
      ];
      const days = dates.map((date) => ({
        date,
        slots: freeSlots({
          date,
          day: week[weekdayOf(date)],
          durationMin: withBuffer,
          busy,
          stepMin: 15,
          notBefore: date === today ? now : undefined,
        }),
      }));
      return { pref, options: pickRescheduleOptions({ days, pref, original }), durationMin, ...shown, messages: thread, offer };
    });
    return res ? ok(res) : fail("NOT_FOUND");
  } catch {
    return fail("UNKNOWN");
  }
}

const offerInput = z.object({
  id: z.string().uuid(),
  slots: z
    .array(z.object({ date: z.string().refine(isDateStr), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }))
    .min(1)
    .max(4),
});

/**
 * "Perguntar à cliente": manda os horários escolhidos numa mensagem só e a cliente responde com o número.
 * De 21h às 6h a oferta fica guardada e sai às 6h (`queued_6h`).
 */
export async function offerRescheduleSlots(input: {
  id: string;
  slots: { date: string; time: string }[];
}): Promise<ActionResult<{ result: OfferSendResult }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = me;
  const p = offerInput.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      const [a] = await tx
        .select({ startsAt: appointments.startsAt, endsAt: appointments.endsAt })
        .from(appointments)
        .where(eq(appointments.id, p.data.id));
      if (!a) return fail("NOT_FOUND");
      const length = a.endsAt.getTime() - a.startsAt.getTime();
      const slots = p.data.slots.map((s) => {
        const startsAt = toInstant(s.date, s.time);
        return { startsAt, endsAt: new Date(startsAt.getTime() + length) };
      });
      return ok(await sendRescheduleOffer(tx, tenantId, p.data.id, slots, port, new Date(), userId));
    });
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/pendencias");
    return ok({ result: res.data });
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Duração ajustada no "Tudo certo?": o atendimento (com o intervalo do fim) atravessa o próximo horário ocupado?
 * Mesma regra de ocupação do agendar (atendimentos e bloqueios). `ignoreBlockId` = evento de fora que vira este
 * agendamento ("Transformar em agendamento"). null = cabe.
 */
export async function bookingConflict(input: {
  date: string;
  time: string;
  serviceIds: string[];
  durationMin: number;
  ignoreBlockId?: string | null;
  /** Quem vai atender (seletor do agendar); sem escolha, a padrão. */
  professionalId?: string | null;
}): Promise<ActionResult<{ at: string; label: string } | null>> {
  const me = await requireTenant();
  const p = z
    .object({
      date: z.string().refine(isDateStr),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      serviceIds: z.array(z.string().uuid()).min(1).max(5),
      durationMin: z.number().refine(isDuration),
      ignoreBlockId: z.string().uuid().nullish(),
    })
    .safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const { date, time, serviceIds, durationMin, ignoreBlockId } = p.data;
  try {
    const prof = bookingProfessionalId(await loadAgendaScope(me), input.professionalId);
    return ok(
      await withTenant(me.tenantId, async (tx) => {
        const list = (await bookableFor(tx, prof)).filter((s) => serviceIds.includes(s.id));
        const bufferMin = list.length ? Math.max(...list.map((s) => s.bufferMin)) : 0;
        const startsAt = toInstant(date, time);
        const blockedUntil = new Date(startsAt.getTime() + (durationMin + bufferMin) * 60_000);
        // O dia todo e o seguinte (atendimento que passa da meia-noite)
        const range: [Date, Date] = [dayRange(date)[0], new Date(dayRange(date)[1].getTime() + 86_400_000)];
        const [appts, blks] = await Promise.all([listDay(tx, range, prof), listBlocks(tx, range, prof)]);
        const hit = firstConflict(startsAt, blockedUntil, [
          ...appts.map((x) => ({
            startsAt: x.startsAt,
            endsAt: x.blockedUntil,
            label: `${x.clientName.trim().split(/\s+/)[0]}, ${x.serviceName}`,
          })),
          ...blks
            .filter((b) => b.id !== ignoreBlockId)
            .map((b) => ({ startsAt: b.startsAt, endsAt: b.endsAt, label: b.reason?.trim() || "Bloqueio" })),
        ]);
        return hit ? { at: formatTime(hit.startsAt), label: hit.label } : null;
      }),
    );
  } catch {
    return fail("UNKNOWN");
  }
}

/** O que a folha de agendar mostra além das opções: clientes recentes e o texto para a prévia do WhatsApp. */
export type BookingExtras = {
  recentClientIds: string[];
  message: {
    template: string | null;
    name: string | null;
    fullName: boolean;
    pixKey: string | null;
    /** Chave Pix de quem aluga, por profissional (troca a do salão na prévia). */
    proPixKeys?: Record<string, string>;
    /** "Sessão 3 de 6 do seu pacote" vai na mensagem (Ajustes > Mensagens) */
    packageLine: boolean;
    /** WhatsApp ligado, com ou sem a mensagem de agendamento. */
    connected: boolean;
    /** WhatsApp ligado e mensagem de agendamento ativa: agendar manda algo para a cliente. */
    sends: boolean;
  };
  /** Mercado Pago ligado no salão: a venda de pacote pode ir por link */
  linkEnabled: boolean;
};

export async function bookingExtras(): Promise<ActionResult<BookingExtras>> {
  const { tenantId } = await requireTenant();
  try {
    return ok(
      await withTenant(tenantId, async (tx) => {
        const recent = await tx
          .select({ clientId: appointments.clientId, last: max(appointments.createdAt) })
          .from(appointments)
          .groupBy(appointments.clientId)
          .orderBy(desc(max(appointments.createdAt)))
          .limit(8);
        const [t] = await tx
          .select({
            template: tenants.bookingTemplate,
            name: tenants.name,
            fullName: tenants.clientNameFull,
            pixKey: tenants.pixKey,
            packageLine: tenants.packageLine,
            connected: sql<boolean>`${waConnectedSql}`,
            bookingOn: tenants.bookingNotice,
            depositMode: tenants.depositMode,
          })
          .from(tenants)
          .where(eq(tenants.id, tenantId));
        // Quem aluga recebe no Pix dela: a prévia da folha troca a chave conforme a profissional escolhida
        const renters = await tx
          .select({ id: professionals.id, key: professionals.payoutDetails })
          .from(professionals)
          .where(and(eq(professionals.bond, "rent"), eq(professionals.payoutMethod, "pix")));
        return {
          recentClientIds: recent.map((r) => r.clientId),
          message: {
            template: t?.template ?? null,
            name: t?.name ?? null,
            fullName: t?.fullName ?? false,
            pixKey: t?.pixKey ?? null,
            proPixKeys: Object.fromEntries(renters.flatMap((r) => (r.key?.trim() ? [[r.id, r.key.trim()]] : []))),
            packageLine: t?.packageLine ?? true,
            // Separado de `sends`: com a mensagem desligada, o pedido de sinal e o link do pacote ainda saem
            connected: !!t?.connected,
            sends: !!t?.connected && t.bookingOn !== false,
          },
          linkEnabled: t?.depositMode === "mercadopago",
        };
      }),
    );
  } catch {
    return fail("UNKNOWN");
  }
}

/** Versão atual da agenda do dia, para a tela saber se outro aparelho (ou o WhatsApp) mexeu nela. */
export async function agendaVersion(date: string): Promise<ActionResult<string>> {
  const me = await requireTenant();
  if (!isDateStr(date)) return fail("VALIDATION");
  try {
    const range = dayRange(date);
    // Mesma agenda que a tela mostra (filtrada por profissional), senão o aviso de "mudou" nunca some
    const prof = (await loadAgendaScope(me)).filterId;
    return ok(
      await withTenant(me.tenantId, async (tx) =>
        dayVersion(await listDay(tx, range, prof), await listBlocks(tx, range, prof)),
      ),
    );
  } catch {
    return fail("UNKNOWN");
  }
}

/** Botão "Atualizar" (Calendário e Painel): traz agora os eventos do Google/iPhone; a tela recarrega os dados depois. */
export async function refreshAgenda(): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
  try {
    await forceSyncExternalCalendars(tenantId);
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export async function createAppointment(_prev: ActionResult<{ id: string }> | null, formData: FormData) {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = me;
  // Profissional agenda na própria agenda; dona e gerente escolhem entre as ativas (com uma só, a padrão do salão)
  const professionalId = bookingProfessionalId(await loadAgendaScope(me), formData.get("professionalId"));
  if (!canAs(me, "agenda.edit", professionalId)) return fail("FORBIDDEN");
  const parsed = appointmentInput.safeParse({
    clientId: formData.get("clientId") ?? "",
    // Cada serviço escolhido vem num campo "serviceIds"; vazios são seletores extras ainda sem escolha
    serviceIds: [...new Set(formData.getAll("serviceIds").map(String).filter(Boolean))],
    date: formData.get("date") ?? "",
    time: formData.get("time") ?? "",
  });
  if (!parsed.success) return fail("VALIDATION", String(parsed.error.issues[0]?.path[0] ?? ""));
  const discount = parseDiscount(formData.get("discountKind"), formData.get("discountValue"));
  if (discount === "invalid") return fail("VALIDATION", "discountValue");
  // Duração ajustada no "Tudo certo?" (vazio = soma do catálogo); só muda o término, não o valor
  const durationMin = parseDurationField(formData.get("durationMin"));
  if (durationMin === "invalid") return fail("VALIDATION", "durationMin");
  // Extra: só dígitos e vírgula (até 2 casas, ponto de milhar da máscara aceito); vazio ou zero = sem extra
  const extraRaw = stripThousands(String(formData.get("extraValue") ?? "").trim());
  if (extraRaw && !/^\d{1,5}(,\d{0,2})?$/.test(extraRaw)) return fail("VALIDATION", "extraValue");
  const extraCents = parseExtraCents(extraRaw);
  const extra = extraCents
    ? {
        cents: extraCents,
        label:
          String(formData.get("extraLabel") ?? "")
            .trim()
            .slice(0, 60) || null,
      }
    : null;
  const notes =
    String(formData.get("notes") ?? "")
      .trim()
      .slice(0, 300) || null;
  const picked = parsePayment(formData.get("paid"), formData.get("paymentMethod"), formData.get("depositAmount"));
  if (picked === "invalid") return fail("VALIDATION", "depositAmount");
  // "Pedir sinal" não é pagamento: vai na mensagem de agendamento e fica "Sinal pedido"
  const depositRequestCents = picked && "requestCents" in picked ? picked.requestCents : null;
  const payment = picked && "requestCents" in picked ? null : picked;
  // Quando o link do pagamento sai: só vale com "Pedir ao cliente"; sem pedido os campos são ignorados
  const linkAt = depositRequestCents
    ? parseLinkSchedule(formData.get("depositLinkDate"), formData.get("depositLinkTime"), parsed.data.date, new Date())
    : null;
  if (linkAt === "invalid") return fail("VALIDATION", "depositLinkDate");
  // "Transformar em agendamento": o evento de fora (iPhone/Google) que ocupava o horário sai junto
  const fromBlock = z.string().uuid().safeParse(formData.get("fromBlockId"));
  // Cancelar a reserva que está no horário e agendar no lugar (a tela já perguntou)
  const replaceId = z.string().uuid().safeParse(formData.get("replaceReservedId"));
  const replace = replaceId.success
    ? { reservedId: replaceId.data, notifyClient: formData.get("replaceNotify") === "1" }
    : undefined;
  // Agendado pelo aviso da lista de espera: a entrada sai da fila junto com a gravação
  const waitlistEntry = z.string().uuid().safeParse(formData.get("waitlistEntryId"));
  // Vender o pacote junto: a venda e o horário gravam na mesma transação (um falhando, nenhum fica)
  const sale = parsePackageSale(formData.get("packageSale"));
  if (sale === "invalid") return fail("VALIDATION", "packageSale");
  let packageLink: "now" | "scheduled" | null = null;
  let soldPackageId: string | null = null;
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (fromBlock.success && !(await convertExternalBlock(tx, fromBlock.data))) return fail("NOT_FOUND");
      let packageId: string | undefined;
      if (sale) {
        // Mesma regra da venda na ficha: a profissional vende o do salão todo ou o que a inclui
        if (!(await maySellPackage(tx, me, sale.templateId))) return fail("FORBIDDEN");
        const sold = await sellWithBooking(tx, { tenantId, clientId: parsed.data.clientId, plan: sale, createdBy: userId });
        if (!sold.ok) throw new RollbackWith(fail(sold.code, sold.field));
        packageId = sold.clientPackageId;
        soldPackageId = sold.clientPackageId;
        packageLink = sold.link;
      }
      const r = await insertAppointment(tx, tenantId, {
        ...parsed.data,
        // Com pacote à venda o desconto já vem no preço do pacote (priceCents): o do horário não vale
        discount: sale ? null : discount,
        durationMin,
        extra,
        notes,
        payment,
        depositRequestCents,
        depositLinkAt: linkAt,
        createdBy: userId,
        // Promoção e presente de aniversário não somam com pacote
        usePromotion: !sale && formData.get("usePromotion") === "1",
        promotionOnExtra: formData.get("promotionOnExtra") === "1",
        // Desligado na folha = "0"; sem o campo (outras telas), usa o pacote como antes; vendendo, a sessão é do novo
        usePackage: sale ? true : formData.get("usePackage") !== "0",
        packageId,
        replace,
        professionalId,
        teamPricing: true,
        useBirthdayGift: !sale && formData.get("useBirthdayGift") === "1",
        waitlistEntryId: waitlistEntry.success ? waitlistEntry.data : undefined,
      });
      // sem agendamento, o evento volta como estava (desfaz a transação)
      if (!r.ok && (fromBlock.success || sale)) throw new RollbackWith(r);
      // Renovação feita aqui: depois de o horário pedido pegar a sessão dele, o horário fixo fica com o resto
      if (r.ok && soldPackageId) await relinkOnRenew(tx, tenantId, parsed.data.clientId, soldPackageId);
      return r;
    }, staffAuthor(me)).catch((e) => {
      if (e instanceof RollbackWith) return e.result;
      throw e;
    });
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    if (sale) {
      revalidatePath("/financeiro");
      revalidatePath("/clientes");
      revalidatePath("/planos");
    }
    // A reserva cancelada sai do Google/iPhone
    if (replace) await syncAppointmentSafe(tenantId, replace.reservedId);
    const sync = await syncAppointmentSafe(tenantId, res.data.id);
    // Avisa a cliente que deu certo (dia, horário e, se a profissional quiser, o valor)
    // Evento de fora que virou agendamento: a dona responde "Avisar a cliente?" (padrão: não avisar)
    const quiet = fromBlock.success && formData.get("notifyClient") === "0";
    const message = await sendBookingMessage(tenantId, res.data.id, new Date(), { onlyDeposit: quiet });
    // Link do pacote (sinal ou total): fora da transação, o envio abre a própria e nunca lança. Falha aqui não
    // desfaz a venda; a carteira oferece "Reenviar link"
    const packageLinkResult: PackageSaleLink | null =
      packageLink === "scheduled" ? "scheduled" : packageLink === "now" && soldPackageId ? await sendPackageLinkNow(tenantId, soldPackageId) : null;
    if (packageLinkResult === "sent") revalidatePath("/clientes");
    return ok({
      id: res.data.id,
      credit: res.data.credit,
      session: res.data.session,
      promotion: res.data.promotion,
      birthdayGift: res.data.birthdayGift,
      sync,
      message,
      packageLink: packageLinkResult,
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Filtro "Todas / por profissional" da agenda; null = Todas. Fica num cookie para valer em Painel, Calendário e no "Novo". */
export async function setAgendaFilter(professionalId: string | null): Promise<ActionResult> {
  await requireTenant();
  const jar = await cookies();
  if (professionalId === null) jar.delete(AGENDA_FILTER_COOKIE);
  else if (z.string().uuid().safeParse(professionalId).success)
    jar.set(AGENDA_FILTER_COOKIE, professionalId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  else return fail("VALIDATION");
  revalidatePath("/agenda");
  revalidatePath("/calendario");
  revalidatePath("/vagas");
  return ok();
}

/** O que aconteceu com o link do pacote vendido junto: agendado, ou o resultado do envio na hora. */
export type PackageSaleLink = "scheduled" | PackageLinkOutcome;

/** Reserva (sinal pedido e não pago) que a dona escolheu cancelar para usar o horário dela. */
const replaceInput = z.object({ reservedId: z.string().uuid(), notifyClient: z.boolean() });

/**
 * Remarca pelo arraste: novo começo (HH:MM) e duração em minutos, de 15 em 15. A cliente só recebe o aviso se a dona
 * escolheu "Avisar" na pergunta que abre ao soltar (padrão: não avisa).
 */
export async function rescheduleAppointment(
  id: string,
  date: string,
  time: string,
  durationMin: number,
  notifyClient = false,
  replace?: { reservedId: string; notifyClient: boolean },
  /** Desfazer do arraste: devolve o horario antigo, mesmo que ja tenha passado. */
  isUndo = false,
  /** Arraste entre colunas: passa para esta profissional. */
  professionalId?: string | null,
  /** Começo (ISO) que a conferência mostrou; se o horário já saiu de lá, nada é feito (CHANGED). */
  seenStart?: string,
): Promise<
  ActionResult<{ sync: SyncResult; moved: boolean; notice: RescheduleNoticeResult | null; linkCleared: boolean }>
> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const p = z
    .object({
      id: z.string().uuid(),
      date: z.string().refine(isDateStr),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      durationMin: z
        .number()
        .int()
        .min(15)
        .max(12 * 60)
        .multipleOf(15),
      notifyClient: z.boolean(),
      replace: replaceInput.optional(),
      seenStart: z.string().datetime().optional(),
    })
    .safeParse({ id, date, time, durationMin, notifyClient, replace, seenStart });
  if (!p.success) return fail("VALIDATION");
  const startsAt = toInstant(p.data.date, p.data.time);
  const endsAt = new Date(startsAt.getTime() + p.data.durationMin * 60_000);
  let accepted = false;
  try {
    // Só vale a profissional que o agendar também aceitaria (ativa, deste salão) e que este login pode mexer
    const to = professionalId ?? undefined;
    if (to && (bookingProfessionalId(await loadAgendaScope(me), to) !== to || !canAs(me, "agenda.edit", to))) {
      return fail("FORBIDDEN");
    }
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      const stale = await movedSinceSeen(tx, p.data.id, p.data.seenStart);
      if (stale) return stale;
      // Atendimento futuro não vai para um horário que já venceu (corrigir quem passou e o Desfazer recente seguem livres)
      const [cur] = await tx
        .select({ startsAt: appointments.startsAt })
        .from(appointments)
        .where(eq(appointments.id, p.data.id));
      if (!isUndo && cur && isPastMove(cur.startsAt, startsAt)) return fail("VALIDATION", "time");
      accepted = await isAskedSlot(tx, p.data.id, startsAt);
      const moved = await moveAppointment(
        tx,
        tenantId,
        p.data.id,
        startsAt,
        endsAt,
        p.data.notifyClient ? "now" : "skip",
        p.data.replace,
        to,
      );
      if (moved.ok && moved.data.moved) await clampOpenDepositCharge(tx, p.data.id, startsAt);
      if (moved.ok && accepted) await confirmAsked(tx, p.data.id);
      return moved;
    }, staffAuthor(me));
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    if (p.data.replace) await syncAppointmentSafe(tenantId, p.data.replace.reservedId);
    const sync = await syncAppointmentSafe(tenantId, p.data.id);
    const notice =
      res.data.moved && p.data.notifyClient
        ? await notifyReschedule(tenantId, p.data.id, accepted ? startsAt : undefined)
        : null;
    return ok({ sync, moved: res.data.moved, notice, linkCleared: res.data.linkCleared });
  } catch {
    return fail("UNKNOWN");
  }
}

const editInput = z.object({
  id: z.string().uuid(),
  serviceId: z.string().uuid(),
  date: z.string().refine(isDateStr),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  single: z.boolean().optional(),
  /** true = a dona escolheu avisar a cliente; sem = não avisa (nada sai sem ela escolher) */
  notify: z.boolean().optional(),
  replace: replaceInput.optional(),
  /** Começo (ISO) que a conferência mostrou */
  seenStart: z.string().datetime().optional(),
});

/** Reagenda e/ou troca o serviço pelo card da agenda (a cliente pediu "3" ou combinou por conversa). */
export async function editAppointmentAction(input: {
  id: string;
  serviceId: string;
  date: string;
  time: string;
  /** Tinha vários serviços e a pessoa escolheu um só. */
  single?: boolean;
  /** Avisar a cliente no WhatsApp se o horário mudou (padrão não: a dona escolhe a cada vez). */
  notify?: boolean;
  /** Cancelar esta reserva e usar o horário dela. */
  replace?: { reservedId: string; notifyClient: boolean };
  /** Começo (ISO) que a conferência mostrou; se o horário já saiu de lá, nada é feito (CHANGED). */
  seenStart?: string;
}): Promise<ActionResult<{ sync: SyncResult; notice: RescheduleNoticeResult | null; linkCleared: boolean }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const p = editInput.safeParse(input);
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  try {
    const { id, notify, replace, seenStart, ...fields } = p.data;
    // Sem aviso, mas o horário novo já está na janela do 1º aviso: o aviso sai (senão o lembrete sai solto)
    let notice: RescheduleNotice = notify === true ? "now" : "skip";
    const startsAt = toInstant(fields.date, fields.time);
    let accepted = false;
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [id]))) return fail("FORBIDDEN");
      const stale = await movedSinceSeen(tx, id, seenStart);
      if (stale) return stale;
      accepted = await isAskedSlot(tx, id, startsAt);
      // Já confirmado não pede confirmação no lembrete: vale só a escolha da dona
      if (!accepted) notice = await effectiveEditNotice(tx, tenantId, startsAt, notice);
      const edited = await editAppointment(tx, tenantId, id, fields, notice, replace);
      if (edited.ok && accepted) await confirmAsked(tx, id);
      return edited;
    }, staffAuthor(me));
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/pendencias");
    if (replace) await syncAppointmentSafe(tenantId, replace.reservedId);
    const sync = await syncAppointmentSafe(tenantId, id);
    const noticeResult = res.data.moved && notice === "now" ? await notifyReschedule(tenantId, id, accepted ? startsAt : undefined) : null;
    return ok({ sync, notice: noticeResult, linkCleared: res.data.linkCleared });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Dados da folha "Editar" (duração, desconto, valor adicional, observação). */
export async function loadAppointmentDetails(
  id: string,
): Promise<ActionResult<NonNullable<Awaited<ReturnType<typeof loadDetails>>>>> {
  const { tenantId } = await requireTenant();
  if (!z.string().uuid().safeParse(id).success) return fail("VALIDATION");
  try {
    const d = await withTenant(tenantId, (tx) => loadDetails(tx, id));
    return d ? ok(d) : fail("NOT_FOUND");
  } catch {
    return fail("UNKNOWN");
  }
}

const detailsInput = z.object({
  id: z.string().uuid(),
  durationMin: z.number().int().refine(isDuration),
  discountKind: z.enum(["pct", "brl"]).nullable(),
  discountRaw: z.string().max(20),
  extraRaw: z.string().max(20),
  extraLabel: z.string().max(200),
  notes: z.string().max(2000),
  clientId: z.string().uuid().optional(),
  serviceIds: z.array(z.string().uuid()).min(1).max(5).optional(),
  /** Novo dia (AAAA-MM-DD) e horário (HH:MM); sem = o mesmo início */
  date: z.string().refine(isDateStr).optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  /** A dona escolheu avisar a cliente na pergunta ao salvar (padrão: não) */
  notify: z.boolean().optional(),
  /** Baixou o valor de um pago: devolver a diferença agora em vez de deixar como crédito */
  refundNow: z.boolean().optional(),
  /** Cancelar esta reserva e usar o horário dela (só vale com novo dia/horário ou duração maior) */
  replace: replaceInput.optional(),
});

/**
 * "Editar" pelo card: muda cliente, serviços, duração, desconto, valor adicional e observação. Não muda o início
 * nem manda nada para a cliente (WhatsApp); o Google só é atualizado se o evento mudou (fim, cliente, serviços).
 */
export async function editAppointmentDetailsAction(
  input: z.input<typeof detailsInput>,
): Promise<
  ActionResult<{
    sync: SyncResult | null;
    message: BookingMessageResult | null;
    notice: RescheduleNoticeResult | null;
    /** O link do sinal agendado foi cancelado porque o dia novo não deixa mais mandar na véspera */
    linkCleared: boolean;
    raised: { effect: "receive" | "unmark"; cents: number } | null;
    credited: { cents: number; clientId: string; refunded: boolean } | null;
  }>
> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = me;
  const p = detailsInput.safeParse(input);
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  const discount = parseDiscount(p.data.discountKind, p.data.discountRaw);
  if (discount === "invalid") return fail("VALIDATION", "discountValue");
  const extraCents = p.data.extraRaw.trim() ? parseExtraCents(p.data.extraRaw) : null;
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      return editDetails(tx, tenantId, p.data.id, {
        durationMin: p.data.durationMin,
        discount,
        extra: extraCents ? { cents: extraCents, label: p.data.extraLabel.trim().slice(0, 60) || null } : null,
        notes: p.data.notes.trim().slice(0, 300) || null,
        clientId: p.data.clientId,
        serviceIds: p.data.serviceIds,
        startsAt: p.data.date && p.data.time ? toInstant(p.data.date, p.data.time) : undefined,
      }, p.data.notify && !p.data.clientId ? "now" : "skip", { refundNow: p.data.refundNow === true, createdBy: userId, replace: p.data.replace });
    }, staffAuthor(me));
    if (!res.ok) return res;
    if (p.data.replace) await syncAppointmentSafe(tenantId, p.data.replace.reservedId);
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/pendencias");
    revalidatePath("/calendario");
    revalidatePath("/financeiro");
    if (res.data.credited) revalidatePath("/clientes");
    // Google: o evento mostra serviço, cliente e término (valor e observação não aparecem lá)
    const needsSync = res.data.moved || res.data.endsMoved || res.data.clientChanged || res.data.servicesChanged;
    const sync = needsSync ? await syncAppointmentSafe(tenantId, p.data.id) : null;
    // Só se a dona escolheu "Avisar": mudou o dia/horário da mesma cliente = aviso de remarcação; senão o texto de
    // agendamento (Ajustes > Mensagens), já com o que mudou
    const reschedule = !!p.data.notify && res.data.moved && !res.data.clientChanged;
    const notice = reschedule ? await notifyReschedule(tenantId, p.data.id) : null;
    const message = p.data.notify && !reschedule ? await sendBookingMessage(tenantId, p.data.id) : null;
    return ok({
      sync,
      message,
      notice,
      linkCleared: res.data.linkCleared,
      raised: res.data.raised,
      credited: res.data.credited,
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Trava o horário e confere se ainda começa onde a tela mostrou; sem `seenStart` não lê nada. */
async function movedSinceSeen(tx: Tx, id: string, seenStart?: string): Promise<ActionResult<never> | null> {
  if (seenStart === undefined) return null;
  const h = await lerHorario(tx, id);
  if (!h) return fail("NOT_FOUND");
  return Date.parse(h.startsAt) === Date.parse(seenStart) ? null : fail("CHANGED");
}

/** O horário novo é o que a cliente pediu? Ler antes de mover, que zera o pedido. */
async function isAskedSlot(tx: Tx, id: string, startsAt: Date): Promise<boolean> {
  const [a] = await tx
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      prefDate: appointments.reschedulePrefDate,
      prefTime: appointments.reschedulePrefTime,
      cancelAskedAt: appointments.cancelAskedAt,
      depositRequestedCents: appointments.depositRequestedCents,
      paidCents: paidCentsSql,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  return !!a && acceptsAsked(a, startsAt);
}

/** Aceitou o horário que a cliente pediu: fica confirmado, e o aviso sai da fila (o worker reabriria a confirmação). */
const confirmAsked = (tx: Tx, id: string) =>
  tx.update(appointments).set({ status: "confirmed", rescheduleNoticeAt: null }).where(eq(appointments.id, id));

/**
 * Manda o aviso de remarcação pelo WhatsApp do próprio estúdio. Nunca lança. `confirmedAt` = o horário já ficou
 * confirmado neste início: o aviso não pede confirmação.
 */
async function notifyReschedule(tenantId: string, id: string, confirmedAt?: Date): Promise<RescheduleNoticeResult> {
  try {
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    return await withTenant(tenantId, (tx) =>
      confirmedAt
        ? sendConfirmedRescheduleNotice(tx, tenantId, id, confirmedAt, port)
        : sendRescheduleNotice(tx, tenantId, id, port),
    );
  } catch {
    return "error";
  }
}

const paymentInput = z.object({
  id: z.string().uuid(),
  paid: z.boolean(),
  method: z.enum(PAYMENT_METHODS).nullable().optional(),
  /** Sinal (parte do total), em centavos; sem = pagou tudo */
  amountCents: z.number().int().positive().max(10_000_000).nullable().optional(),
  /** Sinal pedido que agora foi recebido: avisar a cliente no WhatsApp (sai depois do Desfazer) */
  notifyClient: z.boolean().optional(),
  /** "Recebido por" (atendimento de quem aluga) */
  payee: z.enum(["salon", "professional"]).optional(),
});

/** Para a folha de pagamento: quem aluga e quem está com o dinheiro. Null = atendimento do salão. */
export async function payeeChoice(id: string): Promise<ActionResult<{ name: string; payee: "salon" | "professional" } | null>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!z.string().uuid().safeParse(id).success) return fail("VALIDATION");
  try {
    return await withTenant(me.tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [id]))) return fail("FORBIDDEN");
      const [a] = await tx
        .select({ bond: professionals.bond, name: professionals.displayName })
        .from(appointments)
        .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
        .where(eq(appointments.id, id));
      if (a?.bond !== "rent") return ok(null);
      const paid = await livePaidCents(tx, id);
      return ok({ name: a.name, payee: paid > 0 ? await moneyPayee(tx, id, paid) : ("professional" as const) });
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Marca ou desmarca o pagamento da cliente (no detalhe do atendimento ou no Financeiro). */
export async function updatePayment(input: {
  id: string;
  paid: boolean;
  method?: string | null;
  amountCents?: number | null;
  notifyClient?: boolean;
  payee?: "salon" | "professional";
}): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = me;
  const p = paymentInput.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id], "payment.register"))) return fail("FORBIDDEN");
      const wasPending = await depositPending(tx, p.data.id);
      const r = await setPayment(
        tx,
        p.data.id,
        p.data.paid
          ? { method: p.data.method ?? null, amountCents: p.data.amountCents ?? null, payee: p.data.payee }
          : null,
        userId,
      );
      // Sinal pedido coberto agora: confirma o horário e, com o aviso ligado, a cliente recebe "Recebi seu sinal"
      if (r.ok) await afterPaymentChange(tx, p.data.id, wasPending, p.data.notifyClient === true);
      return r;
    }, staffAuthor(me));
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    revalidatePath("/financeiro");
    return ok();
  } catch (e) {
    return e instanceof Error && e.message === "PAYEE_NOT_ALLOWED" ? fail("VALIDATION", "payee") : fail("UNKNOWN");
  }
}

export async function updateStatus(
  id: string,
  status: string,
  /** Cancelar: avisar a cliente no WhatsApp (sai depois do Desfazer) */
  notifyClient = false,
  /** Selo da conferência: se o horário ou o destino do dinheiro mudou desde o resumo, nada é feito (CHANGED) */
  selo?: string,
): Promise<ActionResult<{ sync: SyncResult; wallet: Outcome | null; told: boolean }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = me;
  const p = z
    .object({
      id: z.string().uuid(),
      status: z.enum(STATUSES),
      notifyClient: z.boolean(),
      selo: z.string().max(2000).optional(),
    })
    .safeParse({ id, status, notifyClient, selo });
  if (!p.success) return fail("VALIDATION");
  try {
    let told = false;
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      // Aviso de cancelamento desligado em Ajustes > Mensagens: o "Avisar a cliente" desta vez não manda nada
      if (p.data.notifyClient) {
        const [t] = await tx.select({ on: tenants.cancelNotice }).from(tenants).where(eq(tenants.id, tenantId));
        told = t?.on !== false;
      }
      // Lido (e travado) antes de gravar: o selo compara com o que o resumo mostrou
      const antes = p.data.selo === undefined ? undefined : await lerHorario(tx, p.data.id);
      if (antes === null) return fail("NOT_FOUND");
      // Antes de gravar: num horário que mudou, `setStatus` poderia recusar com outro erro (falta cedo, ocupado)
      if (antes && !mesmoHorario(antes, p.data.selo!)) return fail("CHANGED");
      const r = await setStatus(tx, p.data.id, p.data.status, new Date(), userId, told);
      // Só depois de gravar se sabe o destino do dinheiro; diferente do resumo, desfaz a transação inteira
      if (antes && r.ok && seloDe(antes, r.data.wallet) !== p.data.selo) throw new RollbackWith(fail("CHANGED"));
      return r;
    }, staffAuthor(me)).catch((e) => {
      if (e instanceof RollbackWith) return e.result;
      throw e;
    });
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    revalidatePath("/clientes");
    return ok({ sync: await syncAppointmentSafe(tenantId, p.data.id), wallet: res.data.wallet, told });
  } catch {
    return fail("UNKNOWN");
  }
}

const manyInput = z
  .array(z.object({ id: z.string().uuid(), status: z.enum(STATUSES) }))
  .min(1)
  .max(50);

class Rollback {
  constructor(readonly res: ActionResult<never>) {}
}

/**
 * Vários status de uma vez ("Concluir todos" em Pendências e o Desfazer dele). Tudo numa transação:
 * se um falhar, nenhum muda. O Google é avisado depois, um por um; falha dele não desfaz nada.
 */
export async function updateStatuses(
  items: { id: string; status: string }[],
): Promise<ActionResult<{ sync: SyncResult; returns: number }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = me;
  const p = manyInput.safeParse(items);
  if (!p.success) return fail("VALIDATION");
  let returns = 0;
  try {
    returns = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, p.data.map((it) => it.id)))) throw new Rollback(fail("FORBIDDEN"));
      for (const it of p.data) {
        const r = await setStatus(tx, it.id, it.status, new Date(), userId);
        if (!r.ok) throw new Rollback(r);
      }
      // quantos concluídos ganharam data de retorno (o toast avisa; a lista fica em Clientes)
      const done = p.data.filter((it) => it.status === "done").map((it) => it.id);
      if (!done.length) return 0;
      const [row] = await tx
        .select({ n: count() })
        .from(appointments)
        .where(and(inArray(appointments.id, done), isNotNull(appointments.returnDueOn)));
      return row?.n ?? 0;
    }, staffAuthor(me));
  } catch (e) {
    return e instanceof Rollback ? e.res : fail("UNKNOWN");
  }
  revalidatePath("/agenda");
    revalidatePath("/agendamentos");
  revalidatePath("/calendario");
  revalidatePath("/pendencias");
  let sync: SyncResult = "synced";
  for (const it of p.data) {
    const s = await syncAppointmentSafe(tenantId, it.id);
    if (s === "auth" || s === "failed") sync = s;
    else if (sync === "synced") sync = s;
  }
  return ok({ sync, returns });
}

/** Dados da reserva para a pergunta "cancelar e agendar?"; NOT_FOUND quando deixou de ser reserva (paga, cancelada, passou). */
export type ReservedInfo = {
  id: string;
  client: string;
  service: string;
  startsAt: string;
  endsAt: string;
  leftCents: number;
  full: boolean;
  linkExpiresAt: string | null;
  linkAt: string | null;
  /** Cliente com WhatsApp: só então a tela pergunta se avisa do cancelamento. */
  hasPhone: boolean;
};

export async function reservedInfo(id: string): Promise<ActionResult<ReservedInfo>> {
  const { tenantId } = await requireTenant();
  if (!z.string().uuid().safeParse(id).success) return fail("VALIDATION");
  try {
    return await withTenant(tenantId, async (tx) => {
      const [a] = await tx
        .select({
          startsAt: appointments.startsAt,
          endsAt: appointments.endsAt,
          status: appointments.status,
          depositRequestedCents: appointments.depositRequestedCents,
          paidCents: paidCentsSql,
          owed: owedCentsSql,
          linkAt: appointments.depositLinkAt,
          linkSentAt: appointments.depositLinkSentAt,
          client: clients.name,
          phone: clients.phoneE164,
          service: serviceLabel,
        })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .innerJoin(services, eq(services.id, appointments.serviceId))
        .where(eq(appointments.id, id));
      if (!a || !isReserved(a, new Date())) return fail("NOT_FOUND");
      const requested = a.depositRequestedCents ?? 0;
      // Link agendado que ainda não saiu: a cliente ainda não tem cobrança aberta
      const pending = a.linkAt && !a.linkSentAt ? a.linkAt : null;
      const [charge] = pending
        ? []
        : await tx
            .select({ expiresAt: paymentsOnline.expiresAt })
            .from(paymentsOnline)
            .where(and(eq(paymentsOnline.appointmentId, id), eq(paymentsOnline.status, "open")))
            .orderBy(desc(paymentsOnline.expiresAt))
            .limit(1);
      return ok({
        id,
        client: firstName(a.client),
        service: a.service,
        startsAt: a.startsAt.toISOString(),
        endsAt: a.endsAt.toISOString(),
        leftCents: Math.max(0, requested - a.paidCents),
        full: isFullRequest(requested, a.owed),
        linkExpiresAt: charge?.expiresAt.toISOString() ?? null,
        linkAt: pending?.toISOString() ?? null,
        hasPhone: !!a.phone,
      });
    });
  } catch {
    return fail("UNKNOWN");
  }
}
