import type { Email } from "@/lib/email";
import { phoneLabel } from "@/lib/phone";

/** Minutos que o link de nova senha vale (mesmo valor de resetPasswordTokenExpiresIn no auth.ts). */
export const RESET_LINK_MINUTES = 30;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Primeiro nome para a saudação; vazio se o nome não ajuda. */
function firstName(name: string | null | undefined) {
  const n = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return n.length > 0 && n.length <= 40 ? n : "";
}

/** Minutos/horas que o link de confirmar o e-mail vale (mesmo valor de emailVerification.expiresIn no auth.ts). */
export const VERIFY_LINK_HOURS = 24;

type Block = { greet: string; lead: string; button?: { label: string; url: string }; foot: string };

/**
 * Molde dos e-mails da conta. Layout em tabela e estilo inline (clientes de e-mail ignoram CSS de fora),
 * cores da marca (Lavanda Digital), botão grande para o dedo e o link em texto para quem não vê o botão.
 * `lead` e `foot` já vêm em HTML seguro (só texto fixo + valores escapados).
 */
function layout(subject: string, b: Block) {
  const btn = b.button
    ? `<tr><td align="center" style="padding-bottom:24px">
<a href="${esc(b.button.url)}" style="display:inline-block;background:#6d4aff;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:16px 28px;border-radius:16px">${b.button.label}</a>
</td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#6b6385;padding-bottom:20px">Se o botão não abrir, copie este endereço no navegador:<br><a href="${esc(b.button.url)}" style="color:#5535e6;word-break:break-all">${esc(b.button.url)}</a></td></tr>`
    : "";
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#f6f3ff;font-family:Quicksand,'Segoe UI',Helvetica,Arial,sans-serif;color:#2a2340">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f3ff;padding:32px 16px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:24px;padding:32px 28px;box-shadow:0 8px 32px rgba(109,74,255,.10)">
<tr><td style="font-size:28px;font-weight:700;color:#6d4aff;letter-spacing:-.5px;padding-bottom:20px">bubbly</td></tr>
<tr><td style="font-size:20px;font-weight:700;padding-bottom:8px">${esc(b.greet)}</td></tr>
<tr><td style="font-size:16px;line-height:1.55;padding-bottom:24px">${b.lead}</td></tr>
${btn}
<tr><td style="font-size:13px;line-height:1.5;color:#6b6385;border-top:1px solid #eee9ff;padding-top:16px">${b.foot}</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

const greetOf = (name: string | null | undefined) => {
  const hi = firstName(name);
  return hi ? `Oi, ${hi}!` : "Oi!";
};

/** E-mail do "Esqueci a senha". */
export function resetPasswordEmail(to: string, name: string | null | undefined, url: string): Email {
  const greet = greetOf(name);
  const subject = "Crie sua nova senha do Bubbly";
  const text = [
    greet,
    "",
    "Recebemos um pedido para trocar a senha da sua conta no Bubbly.",
    `Abra o link abaixo para criar a nova senha. Ele vale por ${RESET_LINK_MINUTES} minutos e só funciona uma vez:`,
    "",
    url,
    "",
    "Não foi você? É só ignorar este e-mail: sua senha continua a mesma.",
    "",
    "Bubbly",
  ].join("\n");
  const html = layout(subject, {
    greet,
    lead: `Recebemos um pedido para trocar a senha da sua conta no Bubbly. Toque no botão para criar a nova senha. O link vale por <b>${RESET_LINK_MINUTES} minutos</b> e só funciona uma vez.`,
    button: { label: "Criar nova senha", url },
    foot: "Não foi você? É só ignorar este e-mail: sua senha continua a mesma.",
  });
  return { to, subject, html, text };
}

/** Cadastro por e-mail e senha: confirma que o e-mail é da pessoa antes de liberar a conta. */
export function verifyEmailEmail(to: string, name: string | null | undefined, url: string): Email {
  const greet = greetOf(name);
  const subject = "Confirme seu e-mail no Bubbly";
  const text = [
    greet,
    "",
    "Falta só confirmar que este e-mail é seu para abrir sua conta no Bubbly.",
    `Abra o link abaixo. Ele vale por ${VERIFY_LINK_HOURS} horas:`,
    "",
    url,
    "",
    "Não criou conta no Bubbly? É só ignorar este e-mail: nada acontece sem a confirmação.",
    "",
    "Bubbly",
  ].join("\n");
  const html = layout(subject, {
    greet,
    lead: `Falta só confirmar que este e-mail é seu para abrir sua conta no Bubbly. Toque no botão: você já entra direto. O link vale por <b>${VERIFY_LINK_HOURS} horas</b>.`,
    button: { label: "Confirmar e-mail", url },
    foot: "Não criou conta no Bubbly? É só ignorar este e-mail: nada acontece sem a confirmação.",
  });
  return { to, subject, html, text };
}

/**
 * Alguém tentou criar conta com um e-mail que já tem conta. A tela responde igual (não denuncia quem tem conta);
 * a dona do e-mail é avisada aqui de como entrar. O único link é o da tela de entrar (nada que mude a conta).
 */
export function existingAccountEmail(to: string, name: string | null | undefined, appUrl: string): Email {
  const greet = greetOf(name);
  const subject = "Você já tem conta no Bubbly";
  const login = `${appUrl.replace(/\/$/, "")}/login`;
  const text = [
    greet,
    "",
    "Alguém (talvez você) tentou criar uma conta no Bubbly com este e-mail, mas ele já tem conta.",
    `Para entrar, abra ${login} e use "Continuar com o Google" ou seu e-mail e senha. Esqueceu a senha? Toque em "Esqueci minha senha".`,
    "",
    "Não foi você? É só ignorar: nada mudou na sua conta.",
    "",
    "Bubbly",
  ].join("\n");
  const html = layout(subject, {
    greet,
    lead: `Alguém (talvez você) tentou criar uma conta no Bubbly com este e-mail, mas ele já tem conta. Para entrar, use <b>Continuar com o Google</b> ou seu e-mail e senha. Esqueceu a senha? Toque em <b>Esqueci minha senha</b> na tela de entrar.`,
    button: { label: "Abrir o Bubbly", url: login },
    foot: "Não foi você? É só ignorar: nada mudou na sua conta.",
  });
  return { to, subject, html, text };
}

/** Aviso de senha trocada ou criada em Meu perfil. Sem link de propósito: quem desconfiar fala com o suporte. */
export function passwordChangedEmail(to: string, name: string | null | undefined, kind: "changed" | "created"): Email {
  const greet = greetOf(name);
  const subject = kind === "changed" ? "A senha da sua conta Bubbly mudou" : "Sua conta Bubbly agora tem senha";
  const lead =
    kind === "changed"
      ? "A senha da sua conta na Bubbly foi trocada agora há pouco, e os outros aparelhos saíram da conta."
      : "Uma senha foi criada na sua conta na Bubbly. Agora você também pode entrar com e-mail e senha.";
  const foot = "Não foi você? Fale com a gente respondendo este e-mail.";
  const text = [greet, "", lead, "", foot, "", "Bubbly"].join("\n");
  return { to, subject, html: layout(subject, { greet, lead, foot }), text };
}

const SITE_URL = "https://bubbly.app.br";
const SUPPORT_EMAIL = "suporte@bubbly.app.br";

/** Boas-vindas de quem criou a conta (uma vez). O telefone do suporte vem sempre de quem chama (`getSupportPhone`). */
export function welcomeEmail(to: string, name: string | null | undefined, supportE164: string): Email {
  const greet = greetOf(name);
  const subject = "Boas-vindas à Bubbly";
  const lead = "Sua conta na Bubbly está pronta. Agora é só cadastrar seus serviços e marcar o primeiro horário.";
  const wa = `https://wa.me/${supportE164.replace(/\D/g, "")}`;
  const phone = phoneLabel(supportE164);
  const text = [
    greet,
    "",
    lead,
    "",
    `Abrir a Bubbly: ${SITE_URL}`,
    "",
    `Precisa de ajuda? Fale com a gente no WhatsApp (${phone}): ${wa}`,
    `Ou escreva para ${SUPPORT_EMAIL}.`,
    "",
    "Bubbly",
  ].join("\n");
  const html = layout(subject, {
    greet,
    lead,
    button: { label: "Abrir a Bubbly", url: SITE_URL },
    foot: `Precisa de ajuda? Fale com a gente no WhatsApp: <a href="${wa}" style="color:#5535e6">${esc(phone)}</a>, ou escreva para <a href="mailto:${SUPPORT_EMAIL}" style="color:#5535e6">${SUPPORT_EMAIL}</a>.`,
  });
  return { to, subject, html, text };
}
