import type { Email } from "@/lib/email";

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Data no fuso de São Paulo, `dd/mm/aaaa` (o responsável lê a data em horário local). */
export function dateBR(d: Date): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

/**
 * Aviso ao responsável 7 dias antes de apagar os dados do estabelecimento. Só o dono recebe (decisão 07/12:
 * nenhum aviso aos clientes finais). Sem destinatário aqui: quem envia monta o `to`.
 */
export function closureWarningEmail(input: { name: string; purgeAt: Date; reactivateUrl: string; exportUrl: string }): Omit<Email, "to"> {
  const when = dateBR(input.purgeAt);
  const subject = "Seus dados na Bubbly serão apagados em 7 dias";
  const text = [
    "Oi!",
    "",
    `A conta de ${input.name} está só para consulta e os dados serão apagados em ${when}.`,
    "Reative até lá e nada se perde. Se preferir, baixe seus dados antes.",
    "",
    `Reativar: ${input.reactivateUrl}`,
    `Exportar meus dados: ${input.exportUrl}`,
    "",
    "Depois dessa data, agenda, clientes e o link de reservas são apagados e não voltam. Só ficam os pagamentos e notas, pelo prazo legal.",
    "",
    "Bubbly",
  ].join("\n");
  const btn = (label: string, url: string, bg: string, fg: string) =>
    `<a href="${esc(url)}" style="display:inline-block;background:${bg};color:${fg};text-decoration:none;font-weight:700;font-size:16px;padding:16px 28px;border-radius:16px;margin:0 8px 12px 0">${label}</a>`;
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#f6f3ff;font-family:Quicksand,'Segoe UI',Helvetica,Arial,sans-serif;color:#2a2340">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:24px;padding:32px 28px">
<tr><td style="font-size:28px;font-weight:700;color:#6d4aff;padding-bottom:20px">bubbly</td></tr>
<tr><td style="font-size:20px;font-weight:700;padding-bottom:8px">Oi!</td></tr>
<tr><td style="font-size:16px;line-height:1.55;padding-bottom:24px">A conta de <b>${esc(input.name)}</b> está só para consulta e os dados serão apagados em <b>${when}</b>. Reative até lá e nada se perde. Se preferir, baixe seus dados antes.</td></tr>
<tr><td style="padding-bottom:12px">${btn("Reativar", input.reactivateUrl, "#6d4aff", "#ffffff")}${btn("Exportar meus dados", input.exportUrl, "#ece7ff", "#4a2fd0")}</td></tr>
<tr><td style="font-size:13px;line-height:1.5;color:#6b6385;border-top:1px solid #eee9ff;padding-top:16px">Depois dessa data, agenda, clientes e o link de reservas são apagados e não voltam. Só ficam os pagamentos e notas, pelo prazo legal.</td></tr>
</table></body></html>`;
  return { subject, html, text };
}
