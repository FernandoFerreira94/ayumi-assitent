import "server-only";
import { receiverForAppointment } from "@/features/payments/receiver";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import type { ChangeAuthor } from "@/db/author";
import { appointments, clients, depositProofs, messages, services, tenants } from "@/db/schema";
import { afterPaymentChange, depositPending, serviceLabel, setPayment } from "@/features/appointments/core";
import { sendDepositNotice } from "@/features/messaging/deposit-send";
import type { MessagingPort } from "@/features/messaging/port";
import { sendDirect } from "@/features/messaging/send";
import { recordMessage } from "@/features/messaging/store";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipientsOf } from "@/features/push/recipients-server";
import type { PushPort } from "@/features/push/port";
import type { NoticeScope } from "@/features/push/recipients";
import { slotLabel } from "@/features/reminders/text";
import { appointmentPaidCents, paidCentsSql } from "@/features/wallet/core";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { pixHoldUntil } from "@/features/public-booking/pay-rules";
import { formatBRL } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode } from "@/lib/log";
import type { PayeeHints, ProofFile } from "./read";
import {
  decideProof,
  differenceText,
  proofAckText,
  REASON_LABEL,
  type ProofDecision,
  type ProofReading,
} from "./rules";

const firstName = (name: string) => name.trim().split(/\s+/)[0];
/** A mesma resposta automática não sai de novo para a mesma cliente dentro disso (várias fotos seguidas). */
const ACK_REPEAT_MS = 30 * 60_000;

/** Horário futuro da cliente com sinal pedido que o que ela já pagou ainda não cobre (o mais próximo). */
export async function pendingDepositFor(tx: Tx, clientId: string, now: Date): Promise<string | null> {
  const [row] = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.clientId, clientId),
        inArray(appointments.status, ["pending_confirmation", "confirmed"]),
        gt(appointments.startsAt, now),
        sql`${appointments.depositRequestedCents} > ${paidCentsSql}`,
      ),
    )
    .orderBy(asc(appointments.startsAt))
    .limit(1);
  return row?.id ?? null;
}

export type ProofDeps = {
  port: MessagingPort | null;
  push: PushPort | null;
  fetchMedia: (tenantId: string, externalId: string) => Promise<ProofFile | null>;
  read: (file: ProofFile, hints: PayeeHints) => Promise<ProofReading | null>;
  now?: Date;
};

export type ProofInput = {
  tenantId: string;
  client: { id: string; name: string; phone: string };
  appointmentId: string;
  messageId: string;
  externalId: string;
};

/**
 * A cliente com sinal pendente mandou foto/PDF: baixa, guarda, a IA lê e o sistema decide. Confere tudo = registra o
 * sinal, confirma o horário e manda o recibo na hora. Pago a menos ou dúvida = a cliente recebe um aviso curto e a
 * profissional decide (push + alerta ao abrir o app). Nunca lança: a mensagem já está gravada na conversa.
 */
export async function handleDepositProof(input: ProofInput, deps: ProofDeps): Promise<ProofDecision["kind"] | "error"> {
  const now = deps.now ?? new Date();
  const { tenantId, client, appointmentId } = input;
  try {
    const [t] = await getDb()
      .select({
        name: tenants.name,
        owner: tenants.ownerName,
        pixKey: tenants.pixKey,
        aiEnabled: tenants.aiEnabled,
        depositMode: tenants.depositMode,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    if (!t) return "error";

    const file = await deps.fetchMedia(tenantId, input.externalId);
    // Sinal pelo Mercado Pago: quem confirma é o webhook; a imagem vai para a profissional sem passar pela IA
    // O comprovante é conferido com quem recebe este atendimento (quem aluga: a chave e o nome dela)
    const receiver = await withTenant(tenantId, (tx) => receiverForAppointment(tx, appointmentId));
    const own = receiver?.payee === "professional";
    const mpMode = receiver?.mode === "mercadopago";
    const reading =
      file && t.aiEnabled && !mpMode
        ? await deps.read(file, {
            salon: own ? receiver.name : t.name,
            owner: own ? receiver.name : t.owner,
            pixKey: receiver?.pixKey ?? t.pixKey,
          })
        : null;
    const failure = !file ? "no_media" : mpMode ? "mp_mode" : !t.aiEnabled ? "ai_off" : "ai_failed";

    const result = await withTenant(tenantId, async (tx) => {
      const [a] = await tx
        .select({
          requested: appointments.depositRequestedCents,
          createdAt: appointments.createdAt,
          startsAt: appointments.startsAt,
          service: serviceLabel,
          professionalId: appointments.professionalId,
        })
        .from(appointments)
        .innerJoin(services, eq(services.id, appointments.serviceId))
        .where(eq(appointments.id, appointmentId));
      if (!a?.requested) return null;
      const paid = await appointmentPaidCents(tx, appointmentId);
      const leftCents = Math.max(0, a.requested - paid);
      // Mesmo ID de transação já mandado antes (outro comprovante gravado): print reaproveitado
      const [used] = reading?.txnId
        ? await tx
            .select({ id: depositProofs.id })
            .from(depositProofs)
            .where(and(eq(depositProofs.txnId, reading.txnId), ne(depositProofs.status, "dismissed")))
            .limit(1)
        : [];
      const decision = decideProof(reading, {
        leftCents,
        earliest: a.createdAt,
        now,
        txnUsed: !!used,
        failure,
      });
      const [proof] = await tx
        .insert(depositProofs)
        .values({
          tenantId,
          clientId: client.id,
          appointmentId,
          messageId: input.messageId,
          mime: file?.mime ?? null,
          image: file?.data ?? null,
          status: decision.kind === "confirm" ? "confirmed" : decision.kind,
          reason: decision.kind === "unreadable" ? decision.reason : null,
          amountCents: reading?.amountCents ?? null,
          paidAt: reading?.paidAt ?? null,
          txnId: reading?.txnId ?? null,
          aiConfidence: reading?.confidence ?? null,
          resolvedAt: decision.kind === "confirm" ? now : null,
        })
        .returning({ id: depositProofs.id });
      // A foto fica ligada ao horário na conversa
      await tx.update(messages).set({ appointmentId }).where(eq(messages.id, input.messageId));
      if (decision.kind === "confirm") {
        const r = await settleDeposit(tx, tenantId, appointmentId, paid + decision.amountCents, false, deps.port, now);
        if (!r.ok) {
          // Horário mudou no meio (cancelado, por ex.): a profissional decide
          await tx
            .update(depositProofs)
            .set({ status: "unreadable", reason: "ai_failed", resolvedAt: null })
            .where(eq(depositProofs.id, proof.id));
          return { decision: { kind: "unreadable", reason: "ai_failed" } as ProofDecision, a, leftCents };
        }
      }
      return { decision, a, leftCents };
    });
    if (!result) return "error";
    const { decision, a, leftCents } = result;

    if (decision.kind !== "confirm") await ackClient(input, proofAckText(decision), deps.port, now);

    if (deps.push) {
      const first = firstName(client.name);
      const when = slotLabel(a.startsAt, now);
      const payload =
        decision.kind === "confirm"
          ? {
              title: `${first} pagou o sinal de ${formatBRL(decision.amountCents)}`,
              body: `Comprovante conferido pela IA. Horário de ${a.service} ${when} confirmado.`,
            }
          : decision.kind === "short"
            ? {
                title: `${first} pagou o sinal a menos`,
                body: `Comprovante de ${formatBRL(decision.amountCents)}; faltavam ${formatBRL(leftCents)}. Toque para decidir.`,
              }
            : {
                title: `Confira o comprovante de ${first}`,
                body: `${REASON_LABEL[decision.reason]}. Sinal de ${formatBRL(leftCents)}, ${a.service} ${when}.`,
              };
      const push = deps.push;
      // Com equipe: a profissional do atendimento e dona/gerente (como a resposta da cliente). Lista falhou: todos.
      const only = await appointmentRecipientsOf(tenantId, a.professionalId);
      await withTenant(tenantId, (tx) => sendToAll(tx, push, { ...payload, url: "/agenda" }, only)).catch((e) =>
        console.error(JSON.stringify({ level: "warn", msg: "deposit_proof_push_failed", ...errCode(e) })),
      );
    }
    return decision.kind;
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "deposit_proof_failed", ...errCode(e) }));
    return "error";
  }
}

/** Resposta curta à cliente (uma vez a cada 30 min por horário, mesmo que ela mande várias fotos). Cliente com SAIR não recebe. */
async function ackClient(input: ProofInput, body: string, port: MessagingPort | null, now: Date) {
  const { tenantId, client } = input;
  try {
    const skip = await withTenant(tenantId, async (tx) => {
      const [c] = await tx.select({ out: clients.optedOutAt }).from(clients).where(eq(clients.id, client.id));
      if (!c || c.out) return true;
      const [recent] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.clientId, client.id),
            eq(messages.appointmentId, input.appointmentId),
            eq(messages.direction, "out"),
            eq(messages.kind, "auto_reply"),
            eq(messages.body, body),
            gt(messages.createdAt, new Date(now.getTime() - ACK_REPEAT_MS)),
          ),
        )
        .limit(1);
      return !!recent;
    });
    if (skip || !port) return;
    const sent = await port.sendText(client.phone, body);
    await withTenant(tenantId, (tx) =>
      recordMessage(tx, tenantId, {
        clientId: client.id,
        appointmentId: input.appointmentId,
        direction: "out",
        kind: "auto_reply",
        body,
        externalId: sent.id,
      }),
    );
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "deposit_proof_ack_failed", ...errCode(e) }));
  }
}

/**
 * Registra o que a cliente pagou (total `paidTotal`, crédito incluso) e, se o sinal ficou coberto, confirma o horário
 * e manda o recibo "Recebi seu sinal" na hora. `lowerRequest` = a profissional aceitou um valor menor: o sinal pedido
 * passa a ser o que foi pago.
 */
async function settleDeposit(
  tx: Tx,
  tenantId: string,
  appointmentId: string,
  paidTotal: number,
  lowerRequest: boolean,
  port: MessagingPort | null,
  now: Date,
): Promise<ActionResult> {
  const wasPending = await depositPending(tx, appointmentId);
  const payee = (await receiverForAppointment(tx, appointmentId))?.payee;
  const r = await setPayment(tx, appointmentId, { method: "pix", amountCents: paidTotal, payee }, null);
  if (!r.ok) return r;
  if (lowerRequest) {
    const paid = await appointmentPaidCents(tx, appointmentId);
    await tx
      .update(appointments)
      .set({ depositRequestedCents: sql`least(${appointments.depositRequestedCents}, ${paid})` })
      .where(eq(appointments.id, appointmentId));
  }
  // Sem WhatsApp configurado: confirma na hora, sem recibo (não haveria por onde mandar)
  await afterPaymentChange(tx, appointmentId, wasPending, !!port, now);
  // Sem a espera do Desfazer (não há folha aberta): o recibo sai agora, se o sinal foi coberto
  const due = await tx
    .update(appointments)
    .set({ depositNoticeAt: now })
    .where(and(eq(appointments.id, appointmentId), isNotNull(appointments.depositNoticeAt)))
    .returning({ id: appointments.id });
  if (due.length && port) await sendDepositNotice(tx, tenantId, appointmentId, port, now);
  return ok();
}

export type OpenProof = {
  id: string;
  status: "short" | "unreadable";
  reason: string | null;
  client: string;
  clientId: string;
  service: string;
  when: string;
  amountCents: number | null;
  leftCents: number;
  requestedCents: number;
  hasImage: boolean;
  isPdf: boolean;
  /** Prévia do "Pedir a diferença" (só pago a menos) */
  differencePreview: string | null;
};

/**
 * Quais comprovantes a pessoa vê e resolve: os dos atendimentos dela (profissional) ou todos (dona e gerente), a mesma
 * regra do push (`push/recipients.noticeScope`). `null` = profissional sem agenda ligada ao login: nenhum.
 */
export type ProofScope = NoticeScope | null;
const ALL: ProofScope = { professionalId: null };
const inScope = (scope: ProofScope) =>
  scope === null
    ? sql`false`
    : scope.professionalId
      ? eq(appointments.professionalId, scope.professionalId)
      : undefined;

/** Comprovantes que esperam a profissional (alerta ao abrir o app), do mais antigo ao mais novo. */
export async function listOpenProofs(tx: Tx, now = new Date(), scope: ProofScope = ALL): Promise<OpenProof[]> {
  const rows = await tx
    .select({
      id: depositProofs.id,
      status: depositProofs.status,
      reason: depositProofs.reason,
      amountCents: depositProofs.amountCents,
      hasImage: sql<boolean>`${depositProofs.image} is not null`,
      mime: depositProofs.mime,
      appointmentId: depositProofs.appointmentId,
      client: clients.name,
      clientId: clients.id,
      service: serviceLabel,
      startsAt: appointments.startsAt,
      requested: appointments.depositRequestedCents,
    })
    .from(depositProofs)
    .innerJoin(appointments, eq(appointments.id, depositProofs.appointmentId))
    .innerJoin(clients, eq(clients.id, depositProofs.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        isNull(depositProofs.resolvedAt),
        inArray(depositProofs.status, ["short", "unreadable"]),
        inArray(appointments.status, ["pending_confirmation", "confirmed"]),
        gt(appointments.startsAt, now),
        inScope(scope),
      ),
    )
    .orderBy(asc(depositProofs.createdAt))
    .limit(10);
  const out: OpenProof[] = [];
  for (const r of rows) {
    const paid = await appointmentPaidCents(tx, r.appointmentId);
    const leftCents = Math.max(0, (r.requested ?? 0) - paid);
    const short = r.status === "short" && r.amountCents != null && r.amountCents < leftCents;
    const t = short ? await receiverForAppointment(tx, r.appointmentId) : null;
    out.push({
      id: r.id,
      status: r.status as "short" | "unreadable",
      reason: r.reason ? (REASON_LABEL[r.reason as keyof typeof REASON_LABEL] ?? null) : null,
      client: r.client,
      clientId: r.clientId,
      service: r.service,
      when: slotLabel(r.startsAt, now),
      amountCents: r.amountCents,
      leftCents,
      requestedCents: r.requested ?? 0,
      hasImage: r.hasImage,
      isPdf: r.mime === "application/pdf",
      differencePreview: short
        ? differenceText(
            r.amountCents!,
            leftCents - r.amountCents!,
            t?.pixKey,
            !!pixCopyPaste({ key: t?.pixKey, name: t?.name, city: t?.city, cents: leftCents - r.amountCents! }),
          )
        : null,
    });
  }
  return out;
}

type OpenRow = { id: string; appointmentId: string; clientId: string; status: string; amountCents: number | null };

/** Comprovante em aberto, dentro do recorte de quem pede (fora dele = não existe). */
async function openProof(tx: Tx, id: string, scope: ProofScope): Promise<OpenRow | null> {
  const [p] = await tx
    .select({
      id: depositProofs.id,
      appointmentId: depositProofs.appointmentId,
      clientId: depositProofs.clientId,
      status: depositProofs.status,
      amountCents: depositProofs.amountCents,
    })
    .from(depositProofs)
    .innerJoin(appointments, eq(appointments.id, depositProofs.appointmentId))
    .where(and(eq(depositProofs.id, id), isNull(depositProofs.resolvedAt), inScope(scope)))
    .for("update", { of: depositProofs });
  return p ?? null;
}

const resolve = (tx: Tx, id: string, status: "accepted" | "diff_requested" | "dismissed", now: Date) =>
  tx.update(depositProofs).set({ status, resolvedAt: now }).where(eq(depositProofs.id, id));

/**
 * "Aceitar R$ X" (pago a menos) ou "Marcar sinal recebido" (não deu para ler): registra o valor, confirma o horário e
 * manda o recibo. No pago a menos, o sinal pedido passa a ser o que ela pagou.
 */
export async function acceptProof(
  tenantId: string,
  id: string,
  port: MessagingPort | null,
  now = new Date(),
  scope: ProofScope = ALL,
  /** Quem da equipe tocou em aceitar: é o nome que o histórico do horário mostra na confirmação */
  author?: ChangeAuthor,
): Promise<ActionResult> {
  return withTenant(tenantId, async (tx) => {
    const p = await openProof(tx, id, scope);
    if (!p) return fail("NOT_FOUND");
    const paid = await appointmentPaidCents(tx, p.appointmentId);
    const [a] = await tx
      .select({ requested: appointments.depositRequestedCents })
      .from(appointments)
      .where(eq(appointments.id, p.appointmentId));
    const left = Math.max(0, (a?.requested ?? 0) - paid);
    const short = p.status === "short" && p.amountCents != null && p.amountCents < left;
    const amount = short ? p.amountCents! : left;
    const r = await settleDeposit(tx, tenantId, p.appointmentId, paid + amount, short, port, now);
    if (!r.ok) return r;
    await resolve(tx, id, "accepted", now);
    return ok();
  }, author);
}

/**
 * "Pedir a diferença": registra o que chegou (o horário continua "Sinal pedido") e manda à cliente quanto falta, com o
 * Pix e o copia e cola. O próximo comprovante soma e, se cobrir, confirma sozinho.
 */
export async function requestDifference(
  tenantId: string,
  id: string,
  port: MessagingPort | null,
  now = new Date(),
  scope: ProofScope = ALL,
): Promise<ActionResult> {
  // Sem WhatsApp não dá para pedir: nada é registrado
  if (!port) return fail("WHATSAPP_OFFLINE");
  const prepared = await withTenant(tenantId, async (tx) => {
    const p = await openProof(tx, id, scope);
    if (!p || p.status !== "short" || p.amountCents == null) return fail("NOT_FOUND");
    const paid = await appointmentPaidCents(tx, p.appointmentId);
    const [a] = await tx
      .select({
        requested: appointments.depositRequestedCents,
        startsAt: appointments.startsAt,
        holdUntil: appointments.publicHoldUntil,
        phone: clients.phoneE164,
        out: clients.optedOutAt,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .where(eq(appointments.id, p.appointmentId));
    const left = Math.max(0, (a?.requested ?? 0) - paid) - p.amountCents;
    if (left <= 0) return fail("NOT_FOUND");
    if (!a?.phone || a.out) return fail("WHATSAPP_INVALID_NUMBER");
    const t = await receiverForAppointment(tx, p.appointmentId);
    const payment = { method: "pix" as const, amountCents: paid + p.amountCents, payee: t?.payee };
    const r = await setPayment(tx, p.appointmentId, payment, null);
    if (!r.ok) return r;
    const code = pixCopyPaste({ key: t?.pixKey, name: t?.name, city: t?.city, cents: left });
    // Reserva do link ainda de pé: o prazo do Pix recomeça para o cliente pagar o que falta (nunca encurta)
    const renewed = a.holdUntil ? pixHoldUntil(a.startsAt, now) : null;
    if (renewed && renewed > a.holdUntil!)
      await tx.update(appointments).set({ publicHoldUntil: renewed }).where(eq(appointments.id, p.appointmentId));
    await resolve(tx, id, "diff_requested", now);
    return ok({
      phone: a.phone,
      clientId: p.clientId,
      appointmentId: p.appointmentId,
      text: differenceText(p.amountCents, left, t?.pixKey, !!code),
      code,
    });
  });
  if (!prepared.ok) return prepared;
  const { phone, clientId, appointmentId, text, code } = prepared.data;
  // Já registrado: falha no WhatsApp vira aviso na tela (a profissional pode mandar pela conversa)
  for (const body of code ? [text, code] : [text]) {
    const sent = await sendDirect(port, phone, body);
    if (!sent.ok) return sent;
    await withTenant(tenantId, (tx) =>
      recordMessage(tx, tenantId, {
        clientId,
        appointmentId,
        direction: "out",
        kind: "auto_reply",
        body,
        externalId: sent.data.id,
      }),
    ).catch(() => {});
  }
  return ok();
}

/** "Não é comprovante" / já resolvido pela conversa: some do alerta sem mexer no pagamento. */
export async function dismissProof(
  tenantId: string,
  id: string,
  now = new Date(),
  scope: ProofScope = ALL,
): Promise<ActionResult> {
  return withTenant(tenantId, async (tx) => {
    const p = await openProof(tx, id, scope);
    if (!p) return fail("NOT_FOUND");
    await resolve(tx, id, "dismissed", now);
    return ok();
  });
}

/** Imagem/PDF do comprovante para "Ver comprovante" (só do próprio estúdio, pelo RLS). */
export async function proofFile(
  tenantId: string,
  id: string,
  scope: ProofScope = ALL,
): Promise<{ mime: string; data: Buffer } | null> {
  const [p] = await withTenant(tenantId, (tx) =>
    tx
      .select({ mime: depositProofs.mime, data: depositProofs.image })
      .from(depositProofs)
      .innerJoin(appointments, eq(appointments.id, depositProofs.appointmentId))
      .where(and(eq(depositProofs.id, id), inScope(scope)))
      .orderBy(desc(depositProofs.createdAt))
      .limit(1),
  );
  return p?.data && p.mime ? { mime: p.mime, data: p.data } : null;
}
