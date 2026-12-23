import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { getDb, withTenant, type Tx } from "@/db/client";
import { clientPackages, clients, paymentsOnline, tenants } from "@/db/schema";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { sendDirect } from "@/features/messaging/send";
import { recordMessage } from "@/features/messaging/store";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { isQuietHour, nextSendable } from "@/features/reminders/quiet";
import { formatBRL } from "@/lib/dates";
import type { ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { mpEnabled } from "./accounts";
import { hashLinkToken, type OpenCharge } from "./charges";
import { payLinkUrl } from "./urls";

/** Quanto vale o link do pacote (a cliente pode pagar no dia seguinte; não há horário de atendimento a respeitar). */
export const PACKAGE_LINK_HOURS = 48;
/** Instabilidade do WhatsApp: o link agendado volta em 5 min. */
export const PACKAGE_LINK_RETRY_MS = 5 * 60_000;
/** Janela em que um envio em andamento (trava em link_sent_at) barra o outro: "Reenviar" + varredor. */
const CLAIM_WINDOW_MS = 60_000;

export type PackageLinkOutcome =
  | "sent"
  | "not_pending"
  | "no_phone"
  | "no_mercadopago"
  | "whatsapp_unavailable"
  | "messages_exhausted"
  | "messages_paused"
  | "send_failed";

/** Falhas do envio com resultado próprio; o resto é `send_failed`. */
const OUTCOME_OF: Partial<Record<ErrorCode, PackageLinkOutcome>> = {
  WHATSAPP_UNAVAILABLE: "whatsapp_unavailable",
  MESSAGES_EXHAUSTED: "messages_exhausted",
  MESSAGES_PAUSED: "messages_paused",
};

/** "Pacote Limpeza" vira "limpeza": evita "pacote de pacote limpeza". */
const plainPackageName = (name: string) => name.trim().toLowerCase().replace(/^pacote\s+/, "");

/** Texto do link do restante: o que falta pagar do pacote já ativo. */
export function packageBalanceLinkText(p: { firstName: string; packageName: string; cents: number }, payUrl: string): string {
  return `Oi, ${p.firstName}! Falta ${formatBRL(p.cents)} do seu pacote de ${plainPackageName(p.packageName)}. Pague por Pix ou cartão:\n${payUrl}`;
}

/** Texto exato combinado com o produto; o nome do pacote vai em minúsculas depois de "pacote de". */
export function packageLinkText(
  p: { firstName: string; packageName: string; cents: number; balanceCents?: number | null },
  payUrl: string,
): string {
  const name = plainPackageName(p.packageName);
  // Com restante a receber depois, o que se paga agora é o sinal
  if (p.balanceCents)
    return `Oi, ${p.firstName}! Seu pacote de ${name} está reservado. Pague o sinal de ${formatBRL(p.cents)} por Pix ou cartão para liberar as sessões:\n${payUrl}`;
  return `Oi, ${p.firstName}! Seu pacote de ${name} está reservado. Pague ${formatBRL(p.cents)} por Pix ou cartão para liberar as sessões:\n${payUrl}`;
}

/**
 * Abre (ou reaproveita) a cobrança do pacote: valor = `awaitingCents`, vale 48 h. Reaproveitar uma cobrança aberta,
 * do mesmo valor e ainda não vencida troca o token (o antigo deixa de abrir; o banco só guarda o hash). Outra
 * aberta (valor mudou, vencida) é cancelada. null = não cabe cobrança: pacote inexistente, cancelado, já pago,
 * sem valor ou o estabelecimento não usa o Mercado Pago. Trava a linha do pacote: um "Cancelar" concorrente espera.
 */
export async function openPackageCharge(tx: Tx, clientPackageId: string, now = new Date()): Promise<OpenCharge | null> {
  const [p] = await tx
    .select({
      tenantId: clientPackages.tenantId,
      clientId: clientPackages.clientId,
      awaitingCents: clientPackages.awaitingCents,
      cancelledAt: clientPackages.cancelledAt,
      mode: tenants.depositMode,
    })
    .from(clientPackages)
    .innerJoin(tenants, eq(tenants.id, clientPackages.tenantId))
    .where(eq(clientPackages.id, clientPackageId))
    .for("update", { of: clientPackages });
  if (!p || p.cancelledAt || !p.awaitingCents || p.awaitingCents <= 0 || p.mode !== "mercadopago") return null;
  return openLink(tx, { ...p, clientPackageId, kind: "package", amountCents: p.awaitingCents }, now);
}

/**
 * Abre (ou reaproveita) a cobrança do restante do pacote: valor = `balanceCents`, vale 48 h, mesma lógica de
 * `openPackageCharge`. Só cabe com o pacote já ativo (sinal pago: `awaiting_cents` nulo). null = pacote inexistente,
 * cancelado, ainda aguardando o sinal, sem restante ou o estabelecimento não usa o Mercado Pago.
 */
export async function openPackageBalanceCharge(
  tx: Tx,
  clientPackageId: string,
  now = new Date(),
): Promise<OpenCharge | null> {
  const [p] = await tx
    .select({
      tenantId: clientPackages.tenantId,
      clientId: clientPackages.clientId,
      awaitingCents: clientPackages.awaitingCents,
      balanceCents: clientPackages.balanceCents,
      cancelledAt: clientPackages.cancelledAt,
      mode: tenants.depositMode,
    })
    .from(clientPackages)
    .innerJoin(tenants, eq(tenants.id, clientPackages.tenantId))
    .where(eq(clientPackages.id, clientPackageId))
    .for("update", { of: clientPackages });
  if (!p || p.cancelledAt || p.awaitingCents !== null || !p.balanceCents || p.balanceCents <= 0 || p.mode !== "mercadopago")
    return null;
  return openLink(tx, { ...p, clientPackageId, kind: "package_balance", amountCents: p.balanceCents }, now);
}

/** Reaproveita a cobrança aberta do mesmo tipo e valor (troca o token) ou cancela as abertas e cria outra. */
async function openLink(
  tx: Tx,
  p: { tenantId: string; clientId: string; clientPackageId: string; kind: "package" | "package_balance"; amountCents: number },
  now: Date,
): Promise<OpenCharge> {
  const { clientPackageId, kind, amountCents } = p;
  const expiresAt = new Date(now.getTime() + PACKAGE_LINK_HOURS * 3_600_000);
  const linkToken = randomBytes(24).toString("base64url");
  const mine = and(
    eq(paymentsOnline.clientPackageId, clientPackageId),
    eq(paymentsOnline.kind, kind),
    eq(paymentsOnline.status, "open"),
  );
  const open = await tx
    .select({ id: paymentsOnline.id, amountCents: paymentsOnline.amountCents, expiresAt: paymentsOnline.expiresAt })
    .from(paymentsOnline)
    .where(mine);
  const reuse = open.find((o) => o.amountCents === amountCents && o.expiresAt > now);
  if (reuse) {
    await tx
      .update(paymentsOnline)
      .set({ linkTokenHash: hashLinkToken(linkToken), expiresAt })
      .where(eq(paymentsOnline.id, reuse.id));
    return { id: reuse.id, linkToken, amountCents, expiresAt };
  }
  if (open.length) await tx.update(paymentsOnline).set({ status: "cancelled" }).where(mine);
  const [c] = await tx
    .insert(paymentsOnline)
    .values({
      tenantId: p.tenantId,
      clientPackageId,
      clientId: p.clientId,
      kind,
      amountCents,
      linkTokenHash: hashLinkToken(linkToken),
      expiresAt,
    })
    .returning({ id: paymentsOnline.id });
  return { id: c!.id, linkToken, amountCents, expiresAt };
}

/** Recusa dentro da transação da cobrança: desfaz a troca do token e devolve o resultado. */
class Refused extends Error {
  constructor(
    readonly outcome: PackageLinkOutcome,
    readonly code?: ErrorCode,
  ) {
    super("package_link_refused");
  }
}

/**
 * O que muda entre o link do sinal/pacote e o do restante: as colunas de agenda e de trava, o que torna o pacote
 * elegível, a cobrança aberta e o texto. O restante só cabe com o pacote já ativo (`awaiting_cents` nulo).
 */
type Variant = {
  /** nomes das colunas (SQL cru) */
  linkAt: string;
  sentAt: string;
  /** condição SQL de pacote elegível, sobre o alias `p` */
  eligible: (alias: string) => string;
  ready: (p: { awaiting: number | null; balance: number | null }) => boolean;
  open: (tx: Tx, id: string, now: Date) => Promise<OpenCharge | null>;
  text: typeof packageLinkText;
  setLinkAt: (v: Date | null) => Partial<typeof clientPackages.$inferInsert>;
  setSentAt: (v: Date | null) => Partial<typeof clientPackages.$inferInsert>;
  linkAtCol: AnyPgColumn;
  sentAtCol: AnyPgColumn;
  logPrefix: string;
  failTitle: (name: string) => string;
  failBody: string;
  failTag: string;
};

const PACKAGE: Variant = {
  linkAt: "link_at",
  sentAt: "link_sent_at",
  eligible: (a) => `${a}.cancelled_at is null and ${a}.awaiting_cents is not null`,
  ready: (p) => p.awaiting !== null,
  open: openPackageCharge,
  text: packageLinkText,
  setLinkAt: (linkAt) => ({ linkAt }),
  setSentAt: (linkSentAt) => ({ linkSentAt }),
  linkAtCol: clientPackages.linkAt,
  sentAtCol: clientPackages.linkSentAt,
  logPrefix: "package_link",
  failTitle: (name) => `O link do pacote de ${name} não saiu`,
  failBody: 'Abra a carteira da cliente e use "Reenviar link".',
  failTag: "link-pacote",
};

const BALANCE: Variant = {
  linkAt: "balance_link_at",
  sentAt: "balance_link_sent_at",
  eligible: (a) => `${a}.cancelled_at is null and ${a}.awaiting_cents is null and ${a}.balance_cents is not null`,
  ready: (p) => p.awaiting === null && p.balance !== null,
  open: openPackageBalanceCharge,
  text: packageBalanceLinkText,
  setLinkAt: (balanceLinkAt) => ({ balanceLinkAt }),
  setSentAt: (balanceLinkSentAt) => ({ balanceLinkSentAt }),
  linkAtCol: clientPackages.balanceLinkAt,
  sentAtCol: clientPackages.balanceLinkSentAt,
  logPrefix: "package_balance_link",
  failTitle: (name) => `O link do restante do pacote de ${name} não saiu`,
  failBody: 'Abra a carteira da cliente e use "Reenviar link".',
  failTag: "link-restante-pacote",
};

/**
 * Trava o envio: grava a coluna de envio = now só se o pacote está elegível (sinal: aguarda pagamento; restante:
 * ativo com restante aberto), não foi cancelado e não há outro envio nos últimos 60 s. A linha fica travada até o
 * fim da transação, então duas chamadas passam uma de cada vez. Devolve o valor anterior, ou undefined se não coube.
 */
async function claimSend(tenantId: string, id: string, now: Date, v: Variant): Promise<{ prev: Date | null } | undefined> {
  const sent = sql.raw(v.sentAt);
  const rows = await withTenant(tenantId, (tx) =>
    tx.execute<{ prev: Date | null }>(sql`
      with cur as (
        select id, ${sent} as prev, cancelled_at, awaiting_cents, balance_cents from client_packages where id = ${id} for update)
      update client_packages p set ${sent} = ${now.toISOString()}::timestamptz from cur
      where p.id = cur.id and ${sql.raw(v.eligible("cur"))}
        and (cur.prev is null or cur.prev <= ${new Date(now.getTime() - CLAIM_WINDOW_MS).toISOString()}::timestamptz)
      returning cur.prev`),
  );
  const row = [...rows][0];
  return row ? { prev: row.prev ? new Date(row.prev) : null } : undefined;
}

/** Devolve a trava (envio que não saiu); só mexe se o valor ainda é o da nossa trava. */
const releaseSend = (tenantId: string, id: string, now: Date, prev: Date | null, v: Variant) =>
  withTenant(tenantId, (tx) =>
    tx
      .update(clientPackages)
      .set(v.setSentAt(prev))
      .where(and(eq(clientPackages.id, id), eq(v.sentAtCol, now))),
  ).catch((e) => log("warn", `${v.logPrefix}_release_failed`, errCode(e)));

/**
 * Manda o link agora (varredor do agendado e "Reenviar link"). Só envia se o pacote está elegível, a cliente tem
 * telefone e não pediu SAIR e o estabelecimento usa o Mercado Pago. A cobrança e o envio vão na mesma transação:
 * se o WhatsApp recusar, o token não troca e o link que a cliente já tem continua abrindo. Saiu = zera a agenda,
 * grava o envio e registra a mensagem. Duas chamadas ao mesmo tempo: só uma envia (a outra volta "not_pending").
 * Nunca lança.
 */
async function sendLinkNow(tenantId: string, clientPackageId: string, now: Date, v: Variant): Promise<PackageLinkOutcome> {
  let claim: { prev: Date | null } | undefined;
  try {
    const [t] = await getDb()
      .select({ mode: tenants.depositMode })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    const [p] = await withTenant(tenantId, (tx) =>
      tx
        .select({
          clientId: clientPackages.clientId,
          name: clientPackages.name,
          awaiting: clientPackages.awaitingCents,
          balance: clientPackages.balanceCents,
          cancelledAt: clientPackages.cancelledAt,
          client: clients.name,
          phone: clients.phoneE164,
          optedOut: clients.optedOutAt,
        })
        .from(clientPackages)
        .innerJoin(clients, eq(clients.id, clientPackages.clientId))
        .where(eq(clientPackages.id, clientPackageId)),
    );
    if (!p || p.cancelledAt || !v.ready(p)) return "not_pending";
    if (!p.phone || p.optedOut) return "no_phone";
    if (!t || t.mode !== "mercadopago" || !mpEnabled()) return "no_mercadopago";
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    if (!port) return "send_failed";

    claim = await claimSend(tenantId, clientPackageId, now, v);
    if (!claim) return "not_pending";

    const phone = p.phone;
    let sent: { text: string; id: string | null };
    try {
      sent = await withTenant(tenantId, async (tx) => {
        const charge = await v.open(tx, clientPackageId, now);
        // Cancelado/pago entre a leitura e a trava, ou sem como cobrar
        if (!charge) throw new Refused("not_pending");
        const text = v.text(
          { firstName: firstName(p.client), packageName: p.name, cents: charge.amountCents, balanceCents: p.balance },
          payLinkUrl(charge.linkToken),
        );
        const res = await sendDirect(port, phone, text);
        if (!res.ok) throw new Refused(OUTCOME_OF[res.code] ?? "send_failed", res.code);
        return { text, id: res.data.id };
      });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      if (e.code) log("warn", `${v.logPrefix}_failed`, { code: e.code });
      await releaseSend(tenantId, clientPackageId, now, claim.prev, v);
      return e.outcome;
    }
    await withTenant(tenantId, async (tx) => {
      await tx
        .update(clientPackages)
        .set({ ...v.setLinkAt(null), ...v.setSentAt(now) })
        .where(eq(clientPackages.id, clientPackageId));
      await recordMessage(tx, tenantId, {
        clientId: p.clientId,
        direction: "out",
        kind: "auto_reply",
        body: sent.text,
        externalId: sent.id,
      });
    }).catch((e) => log("warn", `${v.logPrefix}_mark_failed`, errCode(e)));
    return "sent";
  } catch (e) {
    log("warn", `${v.logPrefix}_error`, errCode(e));
    if (claim) await releaseSend(tenantId, clientPackageId, now, claim.prev, v);
    return "send_failed";
  }
}

/** Link do sinal/pacote: ver `sendLinkNow`. */
export const sendPackageLinkNow = (
  tenantId: string,
  clientPackageId: string,
  now = new Date(),
): Promise<PackageLinkOutcome> => sendLinkNow(tenantId, clientPackageId, now, PACKAGE);

/** Link do restante do pacote já ativo: `not_pending` quando não há restante ou o pacote ainda aguarda o sinal. */
export const sendPackageBalanceLinkNow = (
  tenantId: string,
  clientPackageId: string,
  now = new Date(),
): Promise<PackageLinkOutcome> => sendLinkNow(tenantId, clientPackageId, now, BALANCE);

/** Reagenda o link em 5 min, só se nada mudou desde que a rodada o tomou (segue "Link agendado"). */
async function rescheduleLink(tenantId: string, id: string, now: Date, v: Variant): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx
      .update(clientPackages)
      .set(v.setLinkAt(nextSendable(new Date(now.getTime() + PACKAGE_LINK_RETRY_MS))))
      .where(and(eq(clientPackages.id, id), sql`${v.linkAtCol} is null and ${sql.raw(v.eligible("client_packages"))}`)),
  ).catch((e) => log("warn", `${v.logPrefix}_retry_mark_failed`, errCode(e)));
}

async function sendDueLinks(tenantId: string, now: Date, push: PushPort | null, v: Variant): Promise<number> {
  if (isQuietHour(now)) return 0;
  const linkAt = sql.raw(v.linkAt);
  const due = await withTenant(tenantId, (tx) =>
    tx.execute<{ id: string; client_id: string }>(sql`
      with due as (
        select id from client_packages p
        where ${linkAt} <= ${now.toISOString()}::timestamptz and ${sql.raw(v.eligible("p"))}
        for update skip locked)
      update client_packages p set ${linkAt} = null from due where p.id = due.id
      returning p.id, p.client_id`),
  );
  let sent = 0;
  for (const row of due) {
    const o = await sendLinkNow(tenantId, row.id, now, v);
    if (o === "sent") sent++;
    else if (o === "whatsapp_unavailable") await rescheduleLink(tenantId, row.id, now, v);
    else if (o !== "not_pending" && push) {
      const [c] = await withTenant(tenantId, (tx) =>
        tx.select({ name: clients.name }).from(clients).where(eq(clients.id, row.client_id)),
      ).catch(() => []);
      await withTenant(tenantId, (tx) =>
        sendToAll(tx, push, {
          title: v.failTitle(firstName(c?.name) || "uma cliente"),
          body: v.failBody,
          url: "/clientes",
          tag: v.failTag,
        }),
      ).catch((e) => log("warn", `${v.logPrefix}_push_failed`, errCode(e)));
    }
  }
  return sent;
}

/**
 * Rodada do worker: links de pacote agendados cuja hora chegou. Toma os vencidos num UPDATE atômico (skip locked:
 * pacote que está sendo cancelado nesse instante fica de fora; duas rodadas nunca mandam o mesmo) e manda cada um.
 * WhatsApp instável volta em 5 min; qualquer outro erro deixa link_at nulo (a carteira mostra "Aguardando
 * pagamento" com "Reenviar link") e avisa o responsável no celular. Nada sai de madrugada. Devolve quantos saíram.
 */
export const sendDuePackageLinks = (tenantId: string, now = new Date(), push: PushPort | null = null) =>
  sendDueLinks(tenantId, now, push, PACKAGE);

/** Mesma rodada para o link do restante (`balance_link_at`), só de pacote ativo com restante aberto. */
export const sendDuePackageBalanceLinks = (tenantId: string, now = new Date(), push: PushPort | null = null) =>
  sendDueLinks(tenantId, now, push, BALANCE);
