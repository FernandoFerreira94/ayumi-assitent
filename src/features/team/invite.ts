import { createHash, randomInt } from "node:crypto";
import { hashToken, isTokenShape, newToken } from "@/features/calendar-feed/token";
import { esc } from "@/features/billing/closure-email";
import type { ErrorCode } from "@/lib/errors";
import type { Email } from "@/lib/email";

/** Regras puras do convite: o link vale 48 horas e só o hash do token é guardado. */
export const INVITE_TTL_HOURS = 48;
/** O código de 6 dígitos vale 10 minutos, aceita 5 erros e 5 envios, com 60 s entre um envio e outro. */
export const INVITE_CODE_TTL_MIN = 10;
export const INVITE_CODE_MAX_ATTEMPTS = 5;
export const INVITE_CODE_MAX_SENDS = 5;
export const INVITE_CODE_RESEND_SECONDS = 60;
/** Cookie que leva o token do convite pelo login com o Google (httpOnly, vale 1 hora). */
export const INVITE_COOKIE = "bubbly_invite";
export const INVITE_COOKIE_MAX_AGE = 60 * 60;

export { hashToken as hashInviteToken, isTokenShape as isInviteToken, newToken as newInviteToken };

export const inviteExpiresAt = (now: Date) => new Date(now.getTime() + INVITE_TTL_HOURS * 3_600_000);

/** Por onde o convite (e o código) sai: WhatsApp, e-mail ou os dois. */
export type InviteChannel = "whatsapp" | "email" | "both";

/** Código de 6 dígitos com zeros à esquerda. */
export const newInviteCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const isInviteCode = (v: string) => /^\d{6}$/.test(v);
/** O código só é conferido junto do token: o mesmo número em outro convite dá outro hash. */
export const hashInviteCode = (token: string, code: string) => createHash("sha256").update(`${token}:${code}`).digest("hex");

/** `+5511987651234` → `(11) •••••-1234`. Nunca mande o telefone inteiro ao cliente. */
export function maskPhone(e164: string): string {
  const d = e164.replace(/\D/g, "");
  const local = d.startsWith("55") && d.length > 11 ? d.slice(2) : d;
  return `(${local.slice(0, 2)}) •••••-${local.slice(-4)}`;
}
/** `bia.souza@gmail.com` → `b•••@gmail.com`. */
export function maskEmail(email: string): string {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 1)}•••@${domain}`;
}

export type InviteState = "valid" | "expired" | "used" | "locked" | "invalid";

export function inviteState(
  row: { expiresAt: Date; usedAt: Date | null; lockedAt?: Date | null } | null,
  now: Date,
): InviteState {
  if (!row) return "invalid";
  if (row.usedAt) return "used";
  if (row.lockedAt) return "locked";
  return row.expiresAt.getTime() <= now.getTime() ? "expired" : "valid";
}

const STATE_ERROR: Record<Exclude<InviteState, "valid">, ErrorCode> = {
  invalid: "INVITE_INVALID",
  expired: "INVITE_EXPIRED",
  used: "INVITE_USED",
  locked: "INVITE_LOCKED",
};
export const inviteErrorCode = (s: InviteState): ErrorCode | null => (s === "valid" ? null : STATE_ERROR[s]);

export const inviteUrl = (base: string, token: string) => `${base.replace(/\/$/, "")}/convite/${token}`;

/** Mensagem pronta para mandar pelo WhatsApp; `name` é a pessoa convidada, se já se sabe. */
export function inviteMessage(
  link: string,
  salon: string,
  name?: string | null,
  opts: { profession?: string | null; email?: string | null } = {},
): string {
  const first = name?.trim().split(/\s+/)[0];
  // Cadastro completo: diz o cargo e com qual e-mail entrar (o convite só vale para ele)
  if (first && opts.profession && opts.email)
    return `Oi, ${first}! 💜\nO *${salon}* te convidou para a equipe no Bubbly, como *${opts.profession}*.\n\nEntre com o e-mail *${opts.email}*:\n${link}\n\nO convite vale ${INVITE_TTL_HOURS} horas.\nNa hora de entrar, a Bubbly manda um código para este contato.`;
  const hi = name?.trim() ? `Oi, ${name.trim().split(/\s+/)[0]}!` : "Oi!";
  return `${hi} Te convidei para a agenda do ${salon} no Bubbly. Entre por este link (vale ${INVITE_TTL_HOURS} horas): ${link}`;
}

/** Código por WhatsApp (negrito com `*`). */
export const inviteCodeMessage = (code: string, salon: string) =>
  `Seu código para entrar na equipe do *${salon}* no Bubbly: *${code}*\n\nVale ${INVITE_CODE_TTL_MIN} minutos. Não passe para ninguém.`;

const shell = (subject: string, body: string) => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#f6f3ff;font-family:Quicksand,'Segoe UI',Helvetica,Arial,sans-serif;color:#2a2340">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:24px;padding:32px 28px">
<tr><td style="font-size:28px;font-weight:700;color:#6d4aff;padding-bottom:20px">bubbly</td></tr>
${body}
</table></body></html>`;

/** E-mail do convite. Sem destinatário aqui: quem envia monta o `to`. */
export function inviteEmail(p: { link: string; salon: string; name: string; profession: string | null }): Omit<Email, "to"> {
  const first = p.name.trim().split(/\s+/)[0] || "";
  const subject = `Convite para a equipe do ${p.salon} no Bubbly`;
  const role = p.profession ? `, como ${p.profession}` : "";
  const text = [
    `Oi${first ? `, ${first}` : ""}!`,
    "",
    `O ${p.salon} te convidou para a equipe no Bubbly${role}.`,
    "",
    `Entrar: ${p.link}`,
    "",
    `O convite vale ${INVITE_TTL_HOURS} horas. Na hora de entrar, a Bubbly manda um código para este contato.`,
    "",
    "Bubbly",
  ].join("\n");
  const html = shell(
    subject,
    `<tr><td style="font-size:20px;font-weight:700;padding-bottom:8px">Oi${first ? `, ${esc(first)}` : ""}!</td></tr>
<tr><td style="font-size:16px;line-height:1.55;padding-bottom:24px">O <b>${esc(p.salon)}</b> te convidou para a equipe no Bubbly${p.profession ? `, como <b>${esc(p.profession)}</b>` : ""}.</td></tr>
<tr><td style="padding-bottom:16px"><a href="${esc(p.link)}" style="display:inline-block;background:#6d4aff;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:16px 28px;border-radius:16px">Entrar na equipe</a></td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#6b6385;border-top:1px solid #eee9ff;padding-top:16px">O convite vale ${INVITE_TTL_HOURS} horas. Na hora de entrar, a Bubbly manda um código para este contato.</td></tr>`,
  );
  return { subject, html, text };
}

/** E-mail com o código de 6 dígitos. Sem destinatário aqui: quem envia monta o `to`. */
export function inviteCodeEmail(code: string, salon: string): Omit<Email, "to"> {
  const subject = `Seu código: ${code}`;
  const text = `Seu código para entrar na equipe do ${salon} no Bubbly: ${code}\n\nVale ${INVITE_CODE_TTL_MIN} minutos. Não passe para ninguém.\n\nBubbly`;
  const html = shell(
    subject,
    `<tr><td style="font-size:16px;line-height:1.55;padding-bottom:16px">Seu código para entrar na equipe do <b>${esc(salon)}</b>:</td></tr>
<tr><td style="font-size:36px;font-weight:700;letter-spacing:8px;color:#4a2fd0;padding-bottom:24px">${esc(code)}</td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#6b6385;border-top:1px solid #eee9ff;padding-top:16px">Vale ${INVITE_CODE_TTL_MIN} minutos. Não passe para ninguém.</td></tr>`,
  );
  return { subject, html, text };
}

/** Abre o WhatsApp com a mensagem pronta; sem número, quem convida escolhe o contato. */
export const inviteWhatsappUrl = (message: string, phoneE164?: string) =>
  `https://wa.me/${phoneE164?.replace(/\D/g, "") ?? ""}?text=${encodeURIComponent(message)}`;
