import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { publicBookingDevices } from "@/db/schema";
import { hashTicket } from "./otp-rules";

/** Quanto o aparelho lembrado vale (o cookie dura o mesmo). */
export const DEVICE_DAYS = 180;
const DAY_MS = 86_400_000;

/** Nome do cookie do aparelho lembrado; um por estabelecimento. */
export const deviceCookieName = (slug: string) => `bb_s_${slug}`;

/** Lembra este celular: devolve o token (só o hash fica no banco). Apaga antes os aparelhos vencidos do estabelecimento. */
export async function createDevice(tx: Tx, tenantId: string, phone: string, now: Date): Promise<string> {
  await tx.delete(publicBookingDevices).where(and(eq(publicBookingDevices.tenantId, tenantId), lt(publicBookingDevices.expiresAt, now)));
  const token = randomBytes(32).toString("base64url");
  await tx.insert(publicBookingDevices).values({
    tenantId,
    phoneE164: phone,
    tokenHash: hashTicket(token),
    expiresAt: new Date(now.getTime() + DEVICE_DAYS * DAY_MS),
  });
  return token;
}

/** Telefone do aparelho lembrado deste estabelecimento (não vencido); marca o uso. Token de outro estabelecimento não acha. */
export async function deviceIdentity(tx: Tx, tenantId: string, token: string, now: Date): Promise<{ phone: string } | null> {
  if (!token) return null;
  const [row] = await tx
    .update(publicBookingDevices)
    .set({ lastUsedAt: now })
    .where(
      and(
        eq(publicBookingDevices.tenantId, tenantId),
        eq(publicBookingDevices.tokenHash, hashTicket(token)),
        gt(publicBookingDevices.expiresAt, now),
      ),
    )
    .returning({ phone: publicBookingDevices.phoneE164 });
  return row ? { phone: row.phone } : null;
}

/** Esquece o aparelho (apaga a linha). */
export async function forgetDevice(tx: Tx, tenantId: string, token: string): Promise<void> {
  await tx
    .delete(publicBookingDevices)
    .where(and(eq(publicBookingDevices.tenantId, tenantId), eq(publicBookingDevices.tokenHash, hashTicket(token))));
}
