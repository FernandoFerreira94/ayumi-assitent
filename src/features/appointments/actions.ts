"use server";

import { and, count, desc, eq, inArray, isNotNull, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { appointments, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { mayEditAppointments } from "@/features/team/guard";
import { canAs } from "@/features/team/permissions";
import { AGENDA_FILTER_COOKIE, bookingProfessionalId } from "@/features/team/agenda-scope";
import { loadAgendaScope, withWeeks } from "@/features/team/agenda-scope-server";
import { getWalletSettings } from "@/features/wallet/core";
import { syncAppointmentSafe } from "@/features/google/server";
import { sendBookingMessage, type BookingMessageResult } from "@/features/messaging/booking-send";
import { sendRescheduleNotice } from "@/features/messaging/reschedule-send";
import type { RescheduleNoticeResult } from "@/features/messaging/reschedule-result";
import { messagingForInstance } from "@/features/messaging/evolution";
import type { SyncResult } from "@/features/google/sync";
import { searchClients } from "@/features/clients/core";
import { scopeFor } from "@/features/clients/scope";
import { listBookable } from "@/features/services/core";
import { getHours } from "@/features/hours/core";
import { convertExternalBlock, listBlocks } from "@/features/blocks/core";
import { forceSyncExternalCalendars } from "@/features/blocks/external-sync";
import { dayRange, formatTime, isDateStr, toInstant, todayStr } from "@/lib/dates";
import { freeSlots, weekdayOf } from "@/features/hours/slots";
import type { Outcome } from "@/features/wallet/rules";
import {
  afterPaymentChange,
  depositPending,
  editAppointment,
  editDetails,
  insertAppointment,
  loadDetails,
  listDay,
  moveAppointment,
  setPayment,
  setStatus,
} from "./core";
import { PAYMENT_METHODS, parsePayment } from "./payment";
import { dayVersion } from "./version";
import { isPastMove } from "./reschedule-rules";
import { clampOpenDepositCharge } from "@/features/payments/charges";
import { bookingOptions, type BookingOptions } from "./options";
import { candidateDays, pickRescheduleOptions, type SlotOption } from "./reschedule-options";
import type { DatePref } from "@/features/messaging/date-pref";
import { parseDiscount, parseExtraCents, stripThousands } from "./pricing";
import { firstConflict, isDuration, parseDurationField } from "./duration";
import { appointmentInput, STATUSES } from "./schema";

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
    const [clients, services, hours, wallet] = await withTenant(
      me.tenantId,
      async (tx) =>
        [
          // Profissional: só as clientes dela; cliente de fora ela acha pelo telefone completo (searchBookingClients)
          await searchClients(tx, "", await scopeFor(tx, me)),
          await listBookable(tx),
          await getHours(tx, scope.defaultId),
          await getWalletSettings(tx),
        ] as const,
    );
    return ok({
      ...bookingOptions(clients, services),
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
): Promise<ActionResult<{ slots: string[]; closed: boolean }>> {
  const me = await requireTenant();
  const ids = z.array(z.string().uuid()).min(1).max(5).safeParse(serviceIds);
  if (!isDateStr(date) || !ids.success) return fail("VALIDATION");
  if (durationMin != null && !isDuration(durationMin)) return fail("VALIDATION");
  try {
    // Agenda de quem vai atender (com uma profissional só: o salão todo, como sempre)
    const prof = bookingProfessionalId(await loadAgendaScope(me), professionalId);
    return ok(
      await withTenant(me.tenantId, async (tx) => {
        const list = (await listBookable(tx)).filter((s) => ids.data.includes(s.id));
        const week = await getHours(tx, prof);
        const day = week[weekdayOf(date)];
        if (!list.length || !day) return { slots: [], closed: !day };
        const length = durationMin ?? list.reduce((n, s) => n + s.durationMin, 0);
        const withBuffer = length + Math.max(...list.map((s) => s.bufferMin));
        const range = dayRange(date);
        const [appts, blks] = await Promise.all([listDay(tx, range, prof), listBlocks(tx, range, prof)]);
        const busy = [...appts.map((x) => ({ startsAt: x.startsAt, endsAt: x.blockedUntil })), ...blks];
        const now = new Date();
        const slots = freeSlots({
          date,
          day,
          durationMin: withBuffer,
          busy,
          stepMin: 15,
          notBefore: date === todayStr(now) ? now : undefined,
        });
        return { slots, closed: false };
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
export async function loadRescheduleOptions(
  id: string,
): Promise<ActionResult<{ pref: DatePref | null; options: SlotOption[]; durationMin: number }>> {
  const { tenantId } = await requireTenant();
  if (!z.string().uuid().safeParse(id).success) return fail("VALIDATION");
  try {
    const res = await withTenant(tenantId, async (tx) => {
      const [a] = await tx
        .select({
          startsAt: appointments.startsAt,
          endsAt: appointments.endsAt,
          blockedUntil: appointments.blockedUntil,
          date: appointments.reschedulePrefDate,
          time: appointments.reschedulePrefTime,
          period: appointments.reschedulePrefPeriod,
        })
        .from(appointments)
        .where(eq(appointments.id, id));
      if (!a) return null;
      const now = new Date();
      const today = todayStr(now);
      const pref: DatePref | null =
        a.date || a.time || a.period ? { date: a.date, time: a.time, period: a.period } : null;
      const original = { date: todayStr(a.startsAt), time: formatTime(a.startsAt) };
      const durationMin = Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60_000);
      const withBuffer = Math.max(durationMin, Math.round((a.blockedUntil.getTime() - a.startsAt.getTime()) / 60_000));
      const week = await getHours(tx);
      const dates = candidateDays(pref?.date ?? original.date, today);
      if (!dates.length) return { pref, options: [], durationMin };
      // Uma leitura para a janela toda: a conta de ocupado já ignora o que não cruza o horário
      const range: [Date, Date] = [dayRange(dates[0])[0], dayRange(dates[dates.length - 1])[1]];
      const [appts, blks] = await Promise.all([listDay(tx, range), listBlocks(tx, range)]);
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
      return { pref, options: pickRescheduleOptions({ days, pref, original }), durationMin };
    });
    return res ? ok(res) : fail("NOT_FOUND");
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
        const list = (await listBookable(tx)).filter((s) => serviceIds.includes(s.id));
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
    /** "Sessão 3 de 6 do seu pacote" vai na mensagem (Ajustes > Mensagens) */
    packageLine: boolean;
    /** WhatsApp ligado e mensagem de agendamento ativa: agendar manda algo para a cliente. */
    sends: boolean;
  };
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
            instance: tenants.whatsappInstance,
            bookingOn: tenants.bookingNotice,
          })
          .from(tenants)
          .where(eq(tenants.id, tenantId));
        return {
          recentClientIds: recent.map((r) => r.clientId),
          message: {
            template: t?.template ?? null,
            name: t?.name ?? null,
            fullName: t?.fullName ?? false,
            pixKey: t?.pixKey ?? null,
            packageLine: t?.packageLine ?? true,
            sends: !!t?.instance && t.bookingOn !== false,
          },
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
  const me = await requireTenant();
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
  // "Transformar em agendamento": o evento de fora (iPhone/Google) que ocupava o horário sai junto
  const fromBlock = z.string().uuid().safeParse(formData.get("fromBlockId"));
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (fromBlock.success && !(await convertExternalBlock(tx, fromBlock.data))) return fail("NOT_FOUND");
      const r = await insertAppointment(tx, tenantId, {
        ...parsed.data,
        discount,
        durationMin,
        extra,
        notes,
        payment,
        depositRequestCents,
        createdBy: userId,
        usePromotion: formData.get("usePromotion") === "1",
        // Desligado na folha = "0"; sem o campo (outras telas), usa o pacote como antes
        usePackage: formData.get("usePackage") !== "0",
        professionalId,
        useBirthdayGift: formData.get("useBirthdayGift") === "1",
      });
      // sem agendamento, o evento volta como estava (desfaz a transação)
      if (!r.ok && fromBlock.success) throw new RollbackWith(r);
      return r;
    }).catch((e) => {
      if (e instanceof RollbackWith) return e.result;
      throw e;
    });
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    const sync = await syncAppointmentSafe(tenantId, res.data.id);
    // Avisa a cliente que deu certo (dia, horário e, se a profissional quiser, o valor)
    // Evento de fora que virou agendamento: a dona responde "Avisar a cliente?" (padrão: não avisar)
    const quiet = fromBlock.success && formData.get("notifyClient") === "0";
    const message = await sendBookingMessage(tenantId, res.data.id, new Date(), { onlyDeposit: quiet });
    return ok({
      id: res.data.id,
      credit: res.data.credit,
      session: res.data.session,
      promotion: res.data.promotion,
      birthdayGift: res.data.birthdayGift,
      sync,
      message,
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
  return ok();
}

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
  /** Desfazer do arraste: devolve o horario antigo, mesmo que ja tenha passado. */
  isUndo = false,
): Promise<ActionResult<{ sync: SyncResult; moved: boolean; notice: RescheduleNoticeResult | null }>> {
  const me = await requireTenant();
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
    })
    .safeParse({ id, date, time, durationMin, notifyClient });
  if (!p.success) return fail("VALIDATION");
  const startsAt = toInstant(p.data.date, p.data.time);
  const endsAt = new Date(startsAt.getTime() + p.data.durationMin * 60_000);
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      // Atendimento futuro não vai para um horário que já venceu (corrigir quem passou e o Desfazer recente seguem livres)
      const [cur] = await tx
        .select({ startsAt: appointments.startsAt })
        .from(appointments)
        .where(eq(appointments.id, p.data.id));
      if (!isUndo && cur && isPastMove(cur.startsAt, startsAt)) return fail("VALIDATION", "time");
      const moved = await moveAppointment(tx, tenantId, p.data.id, startsAt, endsAt, p.data.notifyClient ? "now" : "skip");
      if (moved.ok && moved.data.moved) await clampOpenDepositCharge(tx, p.data.id, startsAt);
      return moved;
    });
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    const sync = await syncAppointmentSafe(tenantId, p.data.id);
    const notice = res.data.moved && p.data.notifyClient ? await notifyReschedule(tenantId, p.data.id) : null;
    return ok({ sync, moved: res.data.moved, notice });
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
}): Promise<ActionResult<{ sync: SyncResult; notice: RescheduleNoticeResult | null }>> {
  const me = await requireTenant();
  const { tenantId } = me;
  const p = editInput.safeParse(input);
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  try {
    const { id, notify, ...fields } = p.data;
    const res = await withTenant(tenantId, async (tx) =>
      (await mayEditAppointments(tx, me, [id]))
        ? editAppointment(tx, tenantId, id, fields, notify === true ? "now" : "skip")
        : fail("FORBIDDEN"),
    );
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/pendencias");
    const sync = await syncAppointmentSafe(tenantId, id);
    const notice = res.data.moved && notify === true ? await notifyReschedule(tenantId, id) : null;
    return ok({ sync, notice });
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
    raised: { effect: "receive" | "unmark"; cents: number } | null;
    credited: { cents: number; clientId: string; refunded: boolean } | null;
  }>
> {
  const me = await requireTenant();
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
      }, p.data.notify && !p.data.clientId ? "now" : "skip", { refundNow: p.data.refundNow === true, createdBy: userId });
    });
    if (!res.ok) return res;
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
    return ok({ sync, message, notice, raised: res.data.raised, credited: res.data.credited });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Manda o aviso de remarcação pendente pelo WhatsApp do próprio estúdio. Nunca lança. */
async function notifyReschedule(tenantId: string, id: string): Promise<RescheduleNoticeResult> {
  try {
    const [t] = await getDb()
      .select({ instance: tenants.whatsappInstance })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    const port = t?.instance ? messagingForInstance(t.instance) : null;
    return await withTenant(tenantId, (tx) => sendRescheduleNotice(tx, tenantId, id, port));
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
});

/** Marca ou desmarca o pagamento da cliente (no detalhe do atendimento ou no Financeiro). */
export async function updatePayment(input: {
  id: string;
  paid: boolean;
  method?: string | null;
  amountCents?: number | null;
  notifyClient?: boolean;
}): Promise<ActionResult> {
  const me = await requireTenant();
  const { tenantId, userId } = me;
  const p = paymentInput.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      const wasPending = await depositPending(tx, p.data.id);
      const r = await setPayment(
        tx,
        p.data.id,
        p.data.paid ? { method: p.data.method ?? null, amountCents: p.data.amountCents ?? null } : null,
        userId,
      );
      // Sinal pedido coberto agora: confirma o horário e, com o aviso ligado, a cliente recebe "Recebi seu sinal"
      if (r.ok) await afterPaymentChange(tx, p.data.id, wasPending, p.data.notifyClient === true);
      return r;
    });
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export async function updateStatus(
  id: string,
  status: string,
  /** Cancelar: avisar a cliente no WhatsApp (sai depois do Desfazer) */
  notifyClient = false,
): Promise<ActionResult<{ sync: SyncResult; wallet: Outcome | null; told: boolean }>> {
  const me = await requireTenant();
  const { tenantId, userId } = me;
  const p = z
    .object({ id: z.string().uuid(), status: z.enum(STATUSES), notifyClient: z.boolean() })
    .safeParse({ id, status, notifyClient });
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
      return setStatus(tx, p.data.id, p.data.status, new Date(), userId, told);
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
  const me = await requireTenant();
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
    });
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
