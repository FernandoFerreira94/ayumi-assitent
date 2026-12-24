import type { Email } from "@/lib/email";
import { dateBR, esc } from "./closure-email";

export type TrialNoticeKind = "warn3" | "lastDay";

/** Push ao dono: 3 dias antes e no último dia do teste. Neutro para todos: o servidor não sabe o aparelho (iPhone). */
export function trialPush(kind: TrialNoticeKind): { title: string; body: string; url: "/ajustes/plano"; tag: string } {
  if (kind === "warn3") {
    return {
      title: "Seu teste grátis acaba em 3 dias",
      body: "Veja os detalhes em Meu plano.",
      url: "/ajustes/plano",
      tag: "teste-3-dias",
    };
  }
  return {
    title: "Seu teste grátis acaba hoje",
    body: "Depois a conta fica só para consulta. Veja os detalhes em Meu plano.",
    url: "/ajustes/plano",
    tag: "teste-ultimo-dia",
  };
}

/** E-mail ao dono (nenhum aviso vai a clientes finais). Sem destinatário: quem envia monta o `to`. */
export function trialEmail(input: {
  kind: TrialNoticeKind;
  name: string;
  trialEndsAt: Date;
  subscribeUrl: string;
}): Omit<Email, "to"> {
  const when = dateBR(input.trialEndsAt);
  const subject =
    input.kind === "warn3" ? "Seu teste grátis na Bubbly acaba em 3 dias" : "Seu teste grátis na Bubbly acaba hoje";
  const foot =
    "Se não assinar, a conta fica só para consulta por 90 dias e você pode assinar quando quiser, sem perder nada.";
  const text = [
    "Oi!",
    "",
    `O teste grátis de ${input.name} acaba em ${when}. Para seguir com agenda, lembretes e link de agendamento, assine o plano.`,
    "",
    `Assinar: ${input.subscribeUrl}`,
    "",
    foot,
    "",
    "Bubbly",
  ].join("\n");
  const btn = `<a href="${esc(input.subscribeUrl)}" style="display:inline-block;background:#6d4aff;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:16px 28px;border-radius:16px;margin:0 8px 12px 0">Assinar</a>`;
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#f6f3ff;font-family:Quicksand,'Segoe UI',Helvetica,Arial,sans-serif;color:#2a2340">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:24px;padding:32px 28px">
<tr><td style="font-size:28px;font-weight:700;color:#6d4aff;padding-bottom:20px">bubbly</td></tr>
<tr><td style="font-size:20px;font-weight:700;padding-bottom:8px">Oi!</td></tr>
<tr><td style="font-size:16px;line-height:1.55;padding-bottom:24px">O teste grátis de <b>${esc(input.name)}</b> acaba em <b>${when}</b>. Para seguir com agenda, lembretes e link de agendamento, assine o plano.</td></tr>
<tr><td style="padding-bottom:12px">${btn}</td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#6b6385;border-top:1px solid #eee9ff;padding-top:16px">${foot}</td></tr>
</table></body></html>`;
  return { subject, html, text };
}
