import "server-only";
import { and, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, professionals, services, tenants } from "@/db/schema";
import { bookingText } from "./booking";
import { loadWaTenant, messagingForTenant } from "./provider";
import { buildNotice } from "./notice";
import { sendNoticeDirect } from "./send";
import { failReasonOfCode, recordSendFailure } from "./send-failures";
import { recordMessage } from "./store";
import { serviceLabel } from "@/features/appointments/core";
import { isFullRequest } from "@/features/appointments/reservation";
import { formatBRL } from "@/lib/dates";
import { errCode } from "@/lib/log";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { sessionUseSql } from "@/features/wallet/packages";
import { parseSessionUse } from "@/features/wallet/session-use";
import { clientCall, noticeVars, professionalLabel, withConfirmAsk } from "@/features/reminders/text";
import { asFirstReminder } from "./reschedule-send";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { nextSendable } from "@/features/reminders/quiet";
import { mapLinkUrl } from "@/features/salon/map-link";
import { mpEnabled } from "@/features/payments/accounts";
import { receiverOf } from "@/features/payments/receiver";
import { appointmentPayWay } from "@/features/public-booking/pay-way";
import { openCharge } from "@/features/payments/charges";
import { payLinkUrl } from "@/features/payments/urls";
import { payRetryAt, setPayState } from "./pay-state";
import { profileUrlFor } from "@/features/clients/profile-link";
import { profileLine } from "@/features/clients/profile-link-rules";

export const BOOKING_RETRY_MS = 5 * 60_000;
/** Depois disso a mensagem de agendamento não é mais tentada (o 1º aviso cobre). */
export const BOOKING_RETRY_FOR_MS = 60 * 60_000;

/** sent = a cliente recebeu; failed = o WhatsApp não enviou; skipped = nada a enviar (sem WhatsApp configurado) */
export type BookingMessageResult = "sent" | "failed" | "skipped";

/** No modo manual (botão do cartão), o motivo vira o erro que a tela mostra. */
type Outcome = { r: BookingMessageResult; code?: ErrorCode };

/** Lugar do link do Mercado Pago na prévia (o link de verdade só nasce ao enviar). */
const PREVIEW_PAY_URL = "(link do pagamento)";
const PREVIEW_PROFILE_URL = "(link do cadastro)";

/** Pré-filtro barato (sem banco): chave ligada, sem aniversário e com telefone. O "1º agendamento" é conferido ao criar o link. */
const profileEligible = (a: { hasBirthday: boolean; phone: string | null }, t: { profileLinkOn: boolean } | undefined) =>
  !!t?.profileLinkOn && !a.hasBirthday && !!a.phone;

async function loadBooking(tenantId: string, appointmentId: string) {
  const [t] = await getDb()
    .select({
      name: tenants.name,
      template: tenants.bookingTemplate,
      fullName: tenants.clientNameFull,
      pixKey: tenants.pixKey,
      depositMode: tenants.depositMode,
      address: tenants.address,
      city: tenants.addressCity,
      packageLine: tenants.packageLine,
      first: tenants.firstReminder,
      hours: tenants.reminderHours,
      on: tenants.bookingNotice,
      profileLinkOn: tenants.profileLinkOn,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const [a] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        clientId: clients.id,
        client: clients.name,
        phone: clients.phoneE164,
        hasBirthday: sql<boolean>`${clients.birthDay} is not null`,
        optedOut: clients.optedOutAt,
        service: serviceLabel,
        startsAt: appointments.startsAt,
        status: appointments.status,
        professionalId: appointments.professionalId,
        awaitingOwner: appointments.awaitingOwner,
        holdUntil: appointments.publicHoldUntil,
        createdAt: appointments.createdAt,
        priceCents: appointments.priceCents,
        depositRequestedCents: appointments.depositRequestedCents,
        depositLinkAt: appointments.depositLinkAt,
        paidCents: paidCentsSql,
        owedCents: owedCentsSql,
        session: sessionUseSql(appointments.id, appointments.clientPackageId, appointments.startsAt),
        professional: professionals.displayName,
        teamSize: sql<number>`(select count(*)::int from professionals q where q.tenant_id = ${appointments.tenantId} and q.active)`,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .leftJoin(professionals, eq(professionals.id, appointments.professionalId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(eq(appointments.id, appointmentId)),
  );
  // Sinal e Pix vão para quem recebe este atendimento (quem aluga recebe no Pix dela)
  const receiver = a ? await withTenant(tenantId, (tx) => receiverOf(tx, a.professionalId)) : undefined;
  return { t, a, receiver };
}
type Salon = NonNullable<Awaited<ReturnType<typeof loadBooking>>["t"]>;
type Booking = NonNullable<Awaited<ReturnType<typeof loadBooking>>["a"]>;

/** Sinal pedido que o crédito da cliente ainda não cobriu (centavos). */
const depositLeft = (a: Booking) =>
  a.depositRequestedCents && a.paidCents < a.depositRequestedCents ? a.depositRequestedCents - a.paidCents : 0;

/** Dia em que o link do sinal sai, quando ainda não chegou (null = a cobrança vai junto com a mensagem). */
const pendingLinkAt = (a: Booking, left: number, now: Date) =>
  left && a.depositLinkAt && a.depositLinkAt > now ? a.depositLinkAt : null;

/** Texto da mensagem de agendamento (com o pedido de confirmação quando vale como 1º aviso). */
function composeBooking(
  tenantId: string,
  t: Salon | undefined,
  a: Booking,
  now: Date,
  pay: { left: number; pixKey?: string | null; payUrl: string | null; code: string | null; laterAt?: Date | null },
  profileUrl: string | null = null,
) {
  const deposit = pay.left
    ? {
        cents: pay.left,
        pixKey: pay.pixKey,
        copyPaste: !!pay.code,
        payUrl: pay.payUrl,
        full: isFullRequest(a.depositRequestedCents, a.owedCents),
        laterAt: pay.laterAt ?? null,
        holdUntil: a.holdUntil,
      }
    : null;
  // Sessão do pacote ("Sessão 3 de 6 do seu pacote"), se a dona deixou ligado em Ajustes > Mensagens
  const session = t?.packageLine ? parseSessionUse(a.session) : null;
  // Pago ao agendar ("Já recebi"/pagou tudo): uma linha de recibo, sem pedir nada
  const paid = !deposit && a.paidCents > 0 ? { cents: a.paidCents, full: a.paidCents >= a.priceCents } : null;
  const professional = professionalLabel(a.professional, a.teamSize);
  const body = bookingText({ ...a, deposit, session, paid, professional }, now, {
    template: t?.template,
    name: t?.name,
    fullName: t?.fullName,
    address: t?.address,
    mapUrl: mapLinkUrl(tenantId),
  });
  // Agendou já dentro da janela do 1º aviso: esta mensagem vale como o 1º aviso (pede a confirmação),
  // senão o worker mandaria o lembrete minutos depois da confirmação
  // Com sinal pendente não pede confirmação: quem confirma é o sinal (o 1º aviso lembra o sinal)
  const asReminder = !!t && !deposit && asFirstReminder(a, t, now);
  // Convite para completar o cadastro (só no 1º agendamento): vem antes do pedido de confirmação, que fecha a mensagem
  const full = profileUrl ? `${body}\n\n${profileLine(profileUrl)}` : body;
  return { text: asReminder ? withConfirmAsk(full) : full, asReminder };
}

/** Prévia da mensagem de agendamento para a folha "Mensagens ao cliente" (não abre cobrança nem envia). */
export async function bookingPreview(tenantId: string, appointmentId: string, now = new Date()): Promise<string | null> {
  const { t, a, receiver } = await loadBooking(tenantId, appointmentId);
  if (!a) return null;
  const left = depositLeft(a);
  const online = left > 0 && receiver?.mode === "mercadopago" && mpEnabled();
  // Mesma regra do envio: link agendado para depois mostra só o dia, sem cobrança
  const laterAt = pendingLinkAt(a, left, now);
  return composeBooking(
    tenantId,
    t,
    a,
    now,
    { left, pixKey: receiver?.pixKey, payUrl: online && !laterAt ? PREVIEW_PAY_URL : null, code: null, laterAt },
    profileEligible(a, t) ? PREVIEW_PROFILE_URL : null,
  ).text;
}

/**
 * Avisa a cliente, pelo WhatsApp do estúdio, que o agendamento deu certo. Nunca lança: o agendamento já
 * existe e a falha só vira um aviso para a profissional.
 */
export async function sendBookingMessage(
  tenantId: string,
  appointmentId: string,
  now = new Date(),
  opts: { onlyDeposit?: boolean } = {},
): Promise<BookingMessageResult> {
  return (await deliverBooking(tenantId, appointmentId, now, opts)).r;
}

/**
 * Botão "Enviar agora" do cartão: o estabelecimento pediu, então sai mesmo com a mensagem desligada na Central.
 * Cliente com SAIR, sem telefone ou horário que não está em aberto não recebe (o motivo vai para a tela). Horário que já passou recebe, pois o envio foi pedido.
 */
export async function sendBookingNow(tenantId: string, appointmentId: string, now = new Date()): Promise<ActionResult> {
  const o = await deliverBooking(tenantId, appointmentId, now, { manual: true });
  return o.r === "sent" ? ok() : fail(o.code ?? "UNKNOWN");
}

/** Marca a próxima tentativa da confirmação, enquanto o agendamento tiver menos de 1 h. */
async function markBookingRetry(tenantId: string, appointmentId: string, createdAt: Date, now: Date): Promise<void> {
  if (now.getTime() - createdAt.getTime() >= BOOKING_RETRY_FOR_MS) return;
  await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ bookingRetryAt: nextSendable(new Date(now.getTime() + BOOKING_RETRY_MS)) })
      .where(eq(appointments.id, appointmentId)),
  ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "booking_retry_mark_failed", ...errCode(e) })));
}

async function deliverBooking(
  tenantId: string,
  appointmentId: string,
  now: Date,
  opts: { onlyDeposit?: boolean; manual?: boolean },
): Promise<Outcome> {
  try {
    const { t, a, receiver } = await loadBooking(tenantId, appointmentId);
    // Reserva do link no Mercado Pago: a cliente já está na página de pagamento; a mensagem sai quando pagar.
    // No Pix próprio ela sai já: leva a chave, o código e o prazo, e é por ela que o comprovante volta
    if (a?.holdUntil && (await withTenant(tenantId, (tx) => appointmentPayWay(tx, tenantId, a.professionalId))).way !== "pix")
      return { r: "skipped", code: "NOT_ALLOWED" };
    // Só pelo WhatsApp do próprio estúdio: sem WhatsApp conectado, não envia
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    if (!port) {
      if (a && !opts.manual && !opts.onlyDeposit) await markBookingRetry(tenantId, appointmentId, a.createdAt, now);
      return { r: "skipped", code: "WHATSAPP_OFFLINE" };
    }
    if (!a) return { r: "skipped", code: "NOT_FOUND" };
    // Cliente respondeu SAIR: nada automático. Horário que já passou (atendimento lançado depois) não avisa ninguém
    // Sem telefone (cliente do Instagram): não tem para onde mandar
    if (!a.phone) return { r: "skipped", code: "NO_PHONE" };
    if (a.optedOut) return { r: "skipped", code: "CLIENT_OPTED_OUT" };
    // Automático nunca avisa horário que já passou; o "Enviar agora" é pedido da dona e sai mesmo assim
    if (!opts.manual && a.startsAt <= now) return { r: "skipped", code: "APPOINTMENT_CLOSED" };
    if (a.status !== "pending_confirmation" && a.status !== "confirmed")
      return { r: "skipped", code: "APPOINTMENT_CLOSED" };
    // "Espera meu ok" do link: a cliente só recebe depois que a dona aprova (Aprovar zera a marca e envia)
    if (a.awaitingOwner) return { r: "skipped", code: "NOT_ALLOWED" };
    // Sinal pedido que o crédito da cliente ainda não cobriu: vai com o valor e o Pix
    const left = depositLeft(a);
    // Link agendado para um dia que ainda não chegou: a mensagem só avisa o dia, sem cobrança nem Pix
    const laterAt = pendingLinkAt(a, left, now);
    if (!opts.manual) {
      // Desligada em Ajustes > Mensagens: nada sai ao agendar (o 1º aviso continua, se estiver ligado). Sinal pendente
      // fica como antes: a mensagem com o valor e o Pix sai mesmo assim, senão a cliente não tem como pagar
      // Com o link agendado nada sai agora: ela ainda não tem o que pagar
      if (t && !t.on && (!left || laterAt)) return { r: "skipped" };
      // Evento da agenda pessoal que virou agendamento e a dona escolheu "Não avisar": a cliente já sabe do horário.
      // Só o pedido de sinal sai (senão ela não tem como pagar); o 1º aviso continua no horário dele
      if (opts.onlyDeposit && !left) return { r: "skipped" };
    }
    // Pix "copia e cola" com o valor: vai sozinho numa 2ª mensagem (null = chave não reconhecida; só a chave em texto)
    // Sinal pelo Mercado Pago: link da página de pagamento (o horário confirma sozinho). Sem conta ativa ou sem
    // tempo para o Pix (menos de 30 min), cai no Pix próprio como antes
    const charge =
      left && !laterAt && !a.holdUntil && receiver?.mode === "mercadopago" && mpEnabled()
        ? await withTenant(tenantId, (tx) => openCharge(tx, appointmentId, now)).catch((e) => {
            console.error(JSON.stringify({ level: "warn", msg: "booking_charge_failed", ...errCode(e) }));
            return null;
          })
        : null;
    const payUrl = charge ? payLinkUrl(charge.linkToken) : null;
    const code =
      left && !laterAt && !payUrl
        ? pixCopyPaste({ key: receiver?.pixKey, name: receiver?.name, city: receiver?.city, cents: left })
        : null;
    // Sinal pedido, link já devido e sem como pagar (sem Mercado Pago nem chave Pix): a reserva sai assim mesmo e o
    // worker manda a forma de pagar sozinho quando existir (pay-instructions)
    const noWay = !!left && !laterAt && !payUrl && !receiver?.pixKey?.trim();
    // 1º agendamento de cliente sem aniversário, com a chave ligada: leva o link para completar o cadastro
    const profileUrl = profileEligible(a, t)
      ? await profileUrlFor(
          tenantId,
          { clientId: a.clientId, appointmentId, hasBirthday: a.hasBirthday, hasPhone: !!a.phone },
          true,
          now,
        )
      : null;
    const { text, asReminder } = composeBooking(tenantId, t, a, now, { left, pixKey: receiver?.pixKey, payUrl, code, laterAt }, profileUrl);
    const res = await sendNoticeDirect(
      port,
      a.phone,
      buildNotice("agendamento_confirmado", text, noticeVars(a, now, t)),
    );
    if (!res.ok) {
      console.error(JSON.stringify({ level: "warn", msg: "booking_message_failed", code: res.code }));
      await withTenant(tenantId, (tx) =>
        recordSendFailure(tx, { tenantId, appointmentId, kind: "booking", reason: failReasonOfCode(res.code), now }),
      ).catch((e) =>
        console.error(JSON.stringify({ level: "warn", msg: "booking_failure_record_failed", ...errCode(e) })),
      );
      // Instabilidade (rede, 5xx, tempo esgotado) ou WhatsApp desconectado: o worker tenta de novo em 5 min, por até
      // 1 h desde o agendamento e nunca de madrugada. Sem saldo também tenta. Número recusado não repete
      const retries = ["WHATSAPP_UNAVAILABLE", "WHATSAPP_OFFLINE", "MESSAGES_EXHAUSTED", "MESSAGES_PAUSED"].includes(res.code);
      if (retries) await markBookingRetry(tenantId, appointmentId, a.createdAt, now);
      return { r: "failed", code: res.code };
    }
    // Já saiu: marca quando (a folha do cartão mostra) e tira a nova tentativa pendente. Como 1º aviso, grava também
    // o reminder_sent_at (responder citando esta mensagem vale); senão é só a confirmação (citá-la é conversa)
    await withTenant(tenantId, async (tx) => {
      await tx
        .update(appointments)
        // Saiu com a cobrança de um link cuja hora já passou (retry ou "Enviar agora"): o worker não manda de novo
        .set({
          bookingSentAt: now,
          bookingRetryAt: null,
          ...(a.depositLinkAt && !laterAt && left ? { depositLinkAt: null, depositLinkSentAt: now } : {}),
        })
        .where(eq(appointments.id, appointmentId));
      if (asReminder)
        await tx
          .update(appointments)
          .set({ reminderSentAt: now })
          .where(and(eq(appointments.id, appointmentId), isNull(appointments.reminderSentAt)));
    }).catch((e) =>
      console.error(JSON.stringify({ level: "warn", msg: "booking_reminder_mark_failed", ...errCode(e) })),
    );
    await withTenant(tenantId, async (tx) => {
      await recordMessage(tx, tenantId, {
        clientId: a.clientId,
        appointmentId,
        direction: "out",
        kind: asReminder ? "reminder" : "auto_reply",
        body: text,
        externalId: res.data.id,
      });
    }).catch((e) =>
      console.error(JSON.stringify({ level: "warn", msg: "booking_message_record_failed", ...errCode(e) })),
    );
    if (noWay) await setPayState(tenantId, appointmentId, "nopay");
    // 2ª mensagem só com o código, para a cliente segurar e copiar inteiro. Falha aqui não muda nada: a chave já foi
    if (code) {
      // Modelo "cobranca": o código Pix copia e cola vai no lugar do link
      const pixNotice = buildNotice("cobranca", code, {
        nome: clientCall(a.client, t?.fullName),
        valor: formatBRL(left),
        link: code,
      });
      const second = await sendNoticeDirect(port, a.phone, pixNotice);
      if (second.ok)
        await withTenant(tenantId, (tx) =>
          recordMessage(tx, tenantId, {
            clientId: a.clientId,
            appointmentId,
            direction: "out",
            kind: "auto_reply",
            body: code,
            externalId: second.data.id,
          }),
        ).catch((e) =>
          console.error(JSON.stringify({ level: "warn", msg: "booking_pix_record_failed", ...errCode(e) })),
        );
      else {
        console.error(JSON.stringify({ level: "warn", msg: "booking_pix_failed", code: second.code }));
        // Só o código faltou: o worker reenvia o código, sem repetir a mensagem toda
        await setPayState(tenantId, appointmentId, "code", { retryAt: payRetryAt(now) });
      }
    }
    return { r: "sent" };
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "booking_message_error", ...errCode(e) }));
    return { r: "failed", code: "UNKNOWN" };
  }
}

/**
 * Rodada do worker: mensagens de agendamento que falharam por instabilidade. Toma o pendente num UPDATE atômico
 * (duas rodadas nunca mandam a mesma) e tenta de novo; nova falha volta a marcar a próxima tentativa.
 */
export async function sendDueBookingRetries(
  tenantId: string,
  now = new Date(),
): Promise<{ sent: number; failed: number }> {
  const due = await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ bookingRetryAt: null })
      .where(and(isNotNull(appointments.bookingRetryAt), lte(appointments.bookingRetryAt, now)))
      .returning({ id: appointments.id, reminded: appointments.reminderSentAt }),
  );
  let sent = 0;
  let failed = 0;
  for (const { id, reminded } of due) {
    // O 1º aviso já saiu nesse meio-tempo: não manda a confirmação depois dele
    if (reminded) continue;
    const r = await sendBookingMessage(tenantId, id, now);
    if (r === "sent") sent++;
    else if (r === "failed") failed++;
  }
  return { sent, failed };
}
