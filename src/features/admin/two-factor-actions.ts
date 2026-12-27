"use server";

import { headers } from "next/headers";
import QRCode from "qrcode";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireSession } from "@/lib/session";
import { logAdminAccess } from "./audit";
import { confirmAdminCode } from "./confirm-code";
import { requireAdmin } from "./guard";

/*
 * Ativação do app autenticador do dono, usada só na tela Recebimento (o resto do painel não pede código).
 * Com o 2FA já ligado não se gera outro segredo: senão quem pegasse a sessão trocaria o autenticador.
 */

const passwordSchema = z.object({ password: z.string().max(128).optional() });

/** Passo 1: gera o segredo (QR) e os códigos de recuperação, ainda sem ligar o 2FA. */
export async function startTwoFactorSetup(input: {
  password?: string;
}): Promise<ActionResult<{ qr: string; secret: string; backupCodes: string[] }>> {
  await requireAdmin();
  if ((await requireSession()).user.twoFactorEnabled) return fail("VALIDATION");
  const p = passwordSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION", "password");
  try {
    const r = await auth.api.enableTwoFactor({
      body: { password: p.data.password || undefined, issuer: "Bubbly Admin" },
      headers: await headers(),
    });
    if (!("totpURI" in r) || !r.totpURI) return fail("UNKNOWN");
    const secret = new URL(r.totpURI).searchParams.get("secret") ?? "";
    const qr = await QRCode.toDataURL(r.totpURI, { margin: 1, width: 240 });
    return ok({ qr, secret, backupCodes: r.backupCodes ?? [] });
  } catch (e) {
    if ((e as { body?: { code?: string } })?.body?.code === "INVALID_PASSWORD") return fail("ADMIN_PASSWORD_REQUIRED", "password");
    log("warn", "admin_2fa_setup_error", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Passo final: o primeiro código do app liga o 2FA (mesma conferência, com trava, usada para conectar). */
export async function confirmTwoFactorSetup(input: { code: unknown }): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const r = await confirmAdminCode(userId, input.code);
  if (r.ok) await logAdminAccess({ userId, action: "2fa_enabled" });
  return r;
}
