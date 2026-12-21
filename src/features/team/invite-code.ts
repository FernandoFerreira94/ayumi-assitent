import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { messagingForInstance } from "@/features/messaging/evolution";
import { e2eFakePort, e2eFakeWhatsappFile } from "@/features/public-booking/e2e-fake";
import { sendDirect } from "@/features/messaging/send";
import { sendEmail, type Email } from "@/lib/email";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import {
  hashInviteCode,
  hashInviteToken,
  inviteCodeEmail,
  inviteCodeMessage,
  isInviteCode,
  isInviteToken,
  maskEmail,
  maskPhone,
  newInviteCode,
} from "./invite";
import { salonInstance } from "./invite-send";

/** Portas de envio: trocadas por falsas nos testes. Cada uma devolve se o código saiu. */
export type CodeSendPorts = {
  whatsapp: (tenantId: string, phoneE164: string, text: string) => Promise<boolean>;
  email: (mail: Email) => Promise<boolean>;
};

export const defaultCodePorts: CodeSendPorts = {
  // Pela instância do salão, como o convite; o código não grava `delivery` (é do convite, não do código)
  whatsapp: async (tenantId, phoneE164, text) => {
    // WhatsApp falso do e2e (só em Postgres local _test): o teste lê o código no arquivo
    const fake = e2eFakeWhatsappFile();
    if (fake) {
      await e2eFakePort(fake).sendText(phoneE164, text);
      return true;
    }
    const instance = await salonInstance(tenantId);
    const res = await sendDirect(instance ? messagingForInstance(instance) : null, phoneE164, text);
    return res.ok;
  },
  email: sendEmail,
};

const ISSUE_ERRORS = [
  "INVITE_USED",
  "INVITE_EXPIRED",
  "INVITE_LOCKED",
  "INVITE_CODE_WAIT",
  "INVITE_CODE_LIMIT",
  "INVITE_INVALID",
] as const satisfies readonly ErrorCode[];

/** O RAISE do Postgres chega na causa do erro que o drizzle embrulha. */
function raised(e: unknown): ErrorCode {
  const cause = e instanceof Error ? (e.cause as Error | undefined) : undefined;
  const msg = `${e instanceof Error ? e.message : ""} ${cause?.message ?? ""}`;
  return ISSUE_ERRORS.find((c) => msg.includes(c)) ?? "UNKNOWN";
}

/**
 * Gera o código, grava só o hash (e o throttle) em `issue_invite_code` e manda pelos canais do convite.
 * O throttle vem antes do envio, por isso grava primeiro e, se nenhum canal saiu, desfaz (`undo_invite_code`):
 * envio que não chegou não conta como tentativa nem segura o próximo pedido.
 */
export async function issueInviteCode(
  token: string,
  ports: CodeSendPorts = defaultCodePorts,
): Promise<ActionResult<{ sentTo: string[] }>> {
  if (!isInviteToken(token)) return fail("INVITE_INVALID");
  const hash = hashInviteToken(token);
  const code = newInviteCode();
  type Target = { tenant_id: string; tenant_name: string; phone_e164: string | null; email: string | null; channel: string };
  let target: Target | undefined;
  try {
    target = (
      await getDb().execute<Target>(sql`select * from issue_invite_code(${hash}, ${hashInviteCode(token, code)})`)
    )[0];
  } catch (e) {
    return fail(raised(e));
  }
  if (!target) return fail("INVITE_INVALID");

  const wantWa = (target.channel === "whatsapp" || target.channel === "both") && !!target.phone_e164;
  const wantMail = (target.channel === "email" || target.channel === "both") && !!target.email;
  const [waSent, mailSent] = await Promise.all([
    wantWa
      ? ports.whatsapp(target.tenant_id, target.phone_e164!, inviteCodeMessage(code, target.tenant_name)).catch(() => false)
      : false,
    wantMail
      ? ports.email({ to: target.email!, ...inviteCodeEmail(code, target.tenant_name) }).catch(() => false)
      : false,
  ]);
  const sentTo = [
    ...(waSent ? [`WhatsApp ${maskPhone(target.phone_e164!)}`] : []),
    ...(mailSent ? [maskEmail(target.email!)] : []),
  ];
  if (sentTo.length === 0) {
    await getDb().execute(sql`select undo_invite_code(${hash})`).catch(() => undefined);
    return fail("INVITE_CODE_SEND_FAILED");
  }
  return ok({ sentTo });
}

const CHECK_RESULT: Record<string, ErrorCode> = {
  wrong: "INVITE_CODE_WRONG",
  locked: "INVITE_LOCKED",
  expired_code: "INVITE_CODE_EXPIRED",
  no_code: "INVITE_CODE_REQUIRED",
  invalid: "INVITE_INVALID",
};

/**
 * Confere o código digitado por esta conta. `check_invite_code` não lança (a contagem de erros precisa ficar
 * gravada); o resultado 'ok' marca o convite como conferido por `userId`, e só essa conta consegue aceitar.
 */
export async function verifyInviteCode(token: string, code: string, userId: string): Promise<ActionResult> {
  if (!isInviteToken(token)) return fail("INVITE_INVALID");
  if (!isInviteCode(code)) return fail("INVITE_CODE_REQUIRED");
  const rows = await getDb().execute<{ r: string }>(
    sql`select check_invite_code(${hashInviteToken(token)}, ${hashInviteCode(token, code)}, ${userId}) as r`,
  );
  const r = rows[0]?.r ?? "invalid";
  return r === "ok" ? ok() : fail(CHECK_RESULT[r] ?? "UNKNOWN");
}
