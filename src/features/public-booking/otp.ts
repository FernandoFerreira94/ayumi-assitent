import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { clients, publicBookingAttempts, publicBookingCodes } from "@/db/schema";
import { buildNotice } from "@/features/messaging/notice";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { MessagingQuotaError, sendFailReason, type MessagingPort } from "@/features/messaging/port";
import { phoneCandidates } from "@/features/messaging/replies";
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
import { createDevice } from "./identity";
import { e2eFakePort, e2eFakeWhatsappFile } from "./e2e-fake";
import { tenantBySlug } from "./public";

/** Pontos de troca para teste: a porta de WhatsApp e a conferência ao vivo de que o WhatsApp do estabelecimento está aberto. */
export type OtpDeps = {
  portFor: (tenantId: string) => MessagingPort | null | Promise<MessagingPort | null>;
  whatsappOpen: (tenantId: string) => Promise<boolean>;
};
// O WhatsApp falso do e2e (e2e-fake.ts) só existe em Postgres local _test; fora dele estas são as portas reais.
export const realDeps: OtpDeps = {
  portFor: async (tenantId) => {
    const fake = e2eFakeWhatsappFile();
    if (fake) return e2eFakePort(fake);
    const wa = await loadWaTenant(getDb(), tenantId);
    return wa ? messagingForTenant(wa) : null;
  },
  whatsappOpen: async (tenantId) => !!e2eFakeWhatsappFile() || (await whatsappState(tenantId)) === "open",
};

/**
 * Clientes deste telefone, com e sem o nono dígito (o cadastro pode ter um e a cliente digitar o outro).
 * Se qualquer um pediu SAIR ou foi anonimizado, `blocked` é true. `name` é da cliente ativa, preferindo o número exato.
 */
export async function matchClients(tx: Tx, phone: string) {
  const rows = await tx
    .select({
      id: clients.id,
      name: clients.name,
      phone: clients.phoneE164,
      optedOut: clients.optedOutAt,
      anon: clients.anonymizedAt,
      birthDay: clients.birthDay,
      birthMonth: clients.birthMonth,
    })
    .from(clients)
    .where(inArray(clients.phoneE164, phoneCandidates(phone)));
  const active = rows.filter((r) => !r.optedOut && !r.anon);
  const best = active.find((r) => r.phone === phone) ?? active[0];
  // `client`: a cliente a quem o agendamento pertence. Quem pediu SAIR depois de receber o código continua sendo ela
  // (não se cria outra com o mesmo telefone); só não recebe mensagem (o envio respeita o SAIR).
  const kept = rows.filter((r) => !r.anon);
  const client = best ?? kept.find((r) => r.phone === phone) ?? kept[0] ?? null;
  return { blocked: rows.some((r) => r.optedOut || r.anon), name: best?.name ?? null, client };
}

/** A mesma chave para o número com e sem o nono dígito (senão digitar as duas formas dobraria um limite). */
export const canonicalPhone = (phone: string) => [...phoneCandidates(phone)].sort()[0];

/** Conta 1 uso desta chave (hash) na hora, atômico, e devolve quantos já foram. Usa outra conexão: chame fora de transação. */
export async function bump(key: string, now: Date): Promise<number> {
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
    if (!t || !t.whatsappConnected || !(await deps.whatsappOpen(t.id))) return fail("WHATSAPP_OFF");
    const port = await deps.portFor(t.id);
    if (!port) return fail("WHATSAPP_OFF");

    if ((await bump(`ip:${ip}`, now)) > MAX_CODES_PER_IP_HOUR) return fail("CODE_RATE_LIMITED");
    if ((await bump(`phone:${t.id}:${canonicalPhone(phone)}`, now)) > MAX_CODES_PER_PHONE_HOUR) return fail("CODE_RATE_LIMITED");
    // Limpeza barata: horas de ontem para trás não servem mais
    await getDb().delete(publicBookingAttempts).where(lt(publicBookingAttempts.hour, new Date(now.getTime() - 86_400_000)));

    const code = newCode();
    const send = await withTenant(t.id, async (tx) => {
      // Retenção: código velho (usado ou não) é apagado cerca de 1 dia depois de vencer (a política de privacidade promete isso)
      await tx.delete(publicBookingCodes).where(lt(publicBookingCodes.expiresAt, new Date(now.getTime() - CODE_RETENTION_MS)));
      if ((await matchClients(tx, phone)).blocked) return false;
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
      // No oficial, fora da janela de 24h, sai pelo modelo de autenticação
      const text = `Seu código Bubbly para agendar em ${t.name}: ${code}. Vale ${CODE_MINUTES} minutos.`;
      await port.sendNotice(phone, buildNotice("codigo", text, { codigo: code }));
    } catch (e) {
      console.error(JSON.stringify({ level: "warn", msg: "public_code_send_failed", reason: sendFailReason(e) }));
      // Sem saldo não adianta a cliente tentar de novo: a página manda chamar o estabelecimento
      return fail(e instanceof MessagingQuotaError ? "WHATSAPP_OFF" : "WHATSAPP_UNAVAILABLE");
    }
    return ok();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_code_request_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}

/** Quanto o código vencido ainda fica guardado: cerca de 1 dia (conta pelo vencimento, que usa o mesmo relógio do pedido). */
const CODE_RETENTION_MS = 86_400_000;

const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Confere o código. Com `remember`, também lembra o celular (`deviceToken`). Acertou: o código é gasto e sai um ticket de uso único (só o hash fica no banco, vale 15 min)
 * que a criação do agendamento exige. `knownName` é o nome da cliente já cadastrada com este telefone.
 */
export async function verifyCode(
  slug: string,
  rawPhone: string,
  code: string,
  now: Date,
  opts: { remember?: boolean } = {},
): Promise<ActionResult<{ ticket: string; knownName: string | null; deviceToken: string | null }>> {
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
      // "Lembrar neste celular": o token sai só para a action gravar o cookie (nunca vai ao navegador)
      const deviceToken = opts.remember ? await createDevice(tx, t.id, phone, now) : null;
      return ok({ ticket, knownName: (await matchClients(tx, phone)).name, deviceToken });
    });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "public_code_verify_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}
