import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { clients, publicBookingAttempts, publicBookingCodes } from "@/db/schema";
import { messagingForInstance } from "@/features/messaging/evolution";
import { sendFailReason, type MessagingPort } from "@/features/messaging/port";
import { whatsappState } from "@/features/shell/status";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode } from "@/lib/log";
import { toE164 } from "@/lib/phone";
import {
  CODE_MINUTES,
  MAX_CODES_PER_IP_HOUR,
  MAX_CODES_PER_PHONE_HOUR,
  TICKET_MINUTES,
  checkCode,
  hashCode,
  hashTicket,
  hourStart,
  newCode,
  sha256,
} from "./otp-rules";
import { tenantBySlug } from "./public";

/** Pontos de troca para teste: a porta de WhatsApp e a conferência ao vivo de que o WhatsApp do estabelecimento está aberto. */
export type OtpDeps = {
  portFor: (instance: string) => MessagingPort | null;
  whatsappOpen: (tenantId: string) => Promise<boolean>;
};
const realDeps: OtpDeps = {
  portFor: (instance) => messagingForInstance(instance),
  whatsappOpen: async (tenantId) => (await whatsappState(tenantId)) === "open",
};

/** Conta 1 uso desta chave (hash) na hora, atômico, e devolve quantos já foram. */
async function bump(key: string, now: Date): Promise<number> {
  const [r] = await getDb()
    .insert(publicBookingAttempts)
    .values({ keyHash: sha256(key), hour: hourStart(now) })
    .onConflictDoUpdate({
      target: [publicBookingAttempts.keyHash, publicBookingAttempts.hour],
      set: { count: sql`${publicBookingAttempts.count} + 1` },
    })
    .returning({ count: publicBookingAttempts.count });
  return r.count;
}

/**
 * Pede o código de confirmação: manda 6 dígitos pelo WhatsApp do estabelecimento.
 * A resposta de sucesso é a mesma para telefone conhecido, novo ou que pediu SAIR (não revela quem é cliente).
 * Link desligado ou WhatsApp fora do ar → WHATSAPP_OFF (fala do estabelecimento, não da cliente).
 */
export async function requestCode(
  slug: string,
  rawPhone: string,
  ip: string,
  now: Date,
  deps: OtpDeps = realDeps,
): Promise<ActionResult> {
  try {
    const phone = toE164(rawPhone);
    if (!phone) return fail("VALIDATION", "phone");
    const t = await tenantBySlug(slug);
    if (!t || !t.whatsappInstance || !(await deps.whatsappOpen(t.id))) return fail("WHATSAPP_OFF");
    const port = deps.portFor(t.whatsappInstance);
    if (!port) return fail("WHATSAPP_OFF");

    if ((await bump(`ip:${ip}`, now)) > MAX_CODES_PER_IP_HOUR) return fail("CODE_RATE_LIMITED");
    if ((await bump(`phone:${t.id}:${phone}`, now)) > MAX_CODES_PER_PHONE_HOUR) return fail("CODE_RATE_LIMITED");
    // Limpeza barata: horas de ontem para trás não servem mais
    await getDb().delete(publicBookingAttempts).where(lt(publicBookingAttempts.hour, new Date(now.getTime() - 86_400_000)));

    const code = newCode();
    const send = await withTenant(t.id, async (tx) => {
      const [c] = await tx
        .select({ optedOut: clients.optedOutAt })
        .from(clients)
        .where(and(eq(clients.phoneE164, phone), isNull(clients.anonymizedAt)));
      if (c?.optedOut) return false;
      // O código novo vale sozinho: os anteriores deste telefone deixam de valer
      await tx
        .update(publicBookingCodes)
        .set({ usedAt: now })
        .where(and(eq(publicBookingCodes.phoneE164, phone), isNull(publicBookingCodes.usedAt)));
      await tx.insert(publicBookingCodes).values({
        tenantId: t.id,
        phoneE164: phone,
        codeHash: hashCode(t.id, phone, code),
        expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000),
      });
      return true;
    });
    if (!send) return ok();
    try {
      await port.sendText(phone, `Seu código Bubbly para agendar em ${t.name}: ${code}. Vale ${CODE_MINUTES} minutos.`);
    } catch (e) {
      console.error(JSON.stringify({ level: "warn", msg: "public_code_send_failed", reason: sendFailReason(e) }));
      return fail("WHATSAPP_UNAVAILABLE");
    }
    return ok();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_code_request_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}

const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Confere o código. Acertou: o código é gasto e sai um ticket de uso único (só o hash fica no banco, vale 15 min)
 * que a criação do agendamento exige. `knownName` é o nome da cliente já cadastrada com este telefone.
 */
export async function verifyCode(
  slug: string,
  rawPhone: string,
  code: string,
  now: Date,
): Promise<ActionResult<{ ticket: string; knownName: string | null }>> {
  try {
    const phone = toE164(rawPhone);
    const t = await tenantBySlug(slug);
    if (!phone || !t || !/^\d{6}$/.test(code)) return fail("CODE_INVALID");
    return await withTenant(t.id, async (tx) => {
      const [row] = await tx
        .select()
        .from(publicBookingCodes)
        .where(and(eq(publicBookingCodes.phoneE164, phone), isNull(publicBookingCodes.usedAt)))
        .orderBy(desc(publicBookingCodes.createdAt))
        .limit(1)
        .for("update");
      if (!row) return fail("CODE_INVALID");
      const check = checkCode(row, now, sameHash(row.codeHash, hashCode(t.id, phone, code)));
      if (check.outcome === "expired" || check.outcome === "locked") return fail("CODE_INVALID");
      if (check.outcome === "wrong") {
        await tx
          .update(publicBookingCodes)
          .set({ tries: row.tries + 1, usedAt: check.invalidate ? now : null })
          .where(eq(publicBookingCodes.id, row.id));
        return fail("CODE_INVALID");
      }
      const ticket = randomBytes(32).toString("base64url");
      await tx
        .update(publicBookingCodes)
        .set({ usedAt: now, ticketHash: hashTicket(ticket), ticketExpiresAt: new Date(now.getTime() + TICKET_MINUTES * 60_000) })
        .where(eq(publicBookingCodes.id, row.id));
      const [c] = await tx
        .select({ name: clients.name })
        .from(clients)
        .where(and(eq(clients.phoneE164, phone), isNull(clients.anonymizedAt)));
      return ok({ ticket, knownName: c?.name ?? null });
    });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_code_verify_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}
