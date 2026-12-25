/**
 * Aviso que o salão inicia (lembrete, cobrança, cancelamento...). Leva o texto pronto (o que a cliente recebe pela
 * Evolution e pela Meta dentro da janela de 24h) e as variáveis do modelo aprovado (o que a Meta manda fora da janela).
 * Arquivo sem dependências: o adaptador, a porta e os avisos importam daqui.
 */
export type TemplateKey =
  | "lembrete"
  | "agendamento_confirmado"
  | "remarcacao"
  | "cancelamento"
  | "cobranca"
  | "link_vencido"
  | "pacote"
  | "pagamento_recebido"
  | "preco_alterado"
  | "aniversario"
  | "codigo";

/** Variáveis de cada modelo, na ordem das posições {{1}}, {{2}}... (docs/decisoes/whatsapp-oficial-empresa.md §4.5). */
export const TEMPLATE_VARS: Record<TemplateKey, readonly string[]> = {
  lembrete: ["nome", "data", "hora", "servico", "salao"],
  agendamento_confirmado: ["nome", "data", "hora", "servico"],
  remarcacao: ["nome", "data", "hora"],
  cancelamento: ["nome", "data", "hora"],
  cobranca: ["nome", "valor", "link"],
  link_vencido: ["nome", "data", "hora"],
  pacote: ["nome", "servico", "sessoes"],
  pagamento_recebido: ["nome", "valor"],
  preco_alterado: ["nome", "servico", "data", "hora", "valor"],
  aniversario: ["nome"],
  codigo: ["codigo"],
};

export type Notice = { kind: TemplateKey; vars: Record<string, string>; text: string };

/** Falta variável do modelo: é erro de código (o aviso não monta), nunca dado da cliente. */
export function assertNoticeVars(notice: Notice): void {
  const missing = TEMPLATE_VARS[notice.kind].filter((k) => typeof notice.vars[k] !== "string");
  if (missing.length) throw new Error(`notice_vars_missing:${notice.kind}:${missing.join(",")}`);
}

/** Monta o aviso pegando de `source` só as variáveis do modelo `kind`; falta alguma → lança. */
export function buildNotice(kind: TemplateKey, text: string, source: Record<string, string | undefined>): Notice {
  const vars: Record<string, string> = {};
  for (const k of TEMPLATE_VARS[kind]) {
    const v = source[k];
    if (typeof v === "string") vars[k] = v;
  }
  const notice = { kind, vars, text };
  assertNoticeVars(notice);
  return notice;
}
