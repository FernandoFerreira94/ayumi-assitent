import type { MessageKey } from "@/features/reminders/core";
/**
 * Catálogo dos modelos que o Bubbly cria na conta da Meta de cada salão. Arquivo puro (sem banco nem rede):
 * a criação, o envio e as telas leem daqui. A posição {{n}} segue a ordem de `TEMPLATE_VARS`.
 * A data chega como "amanhã" ou "dia 18/12", por isso não há "em" antes dela.
 */
import { TEMPLATE_VARS, type TemplateKey } from "./notice";

export type TemplateDef = {
  label: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  body: string;
  /** A Meta exige um exemplo por variável para analisar o modelo. */
  example: readonly string[];
  buttons?: readonly string[];
};

const PREFIX = "bubbly_";

/** Texto do botão do modelo de autenticação, que copia o código. */
export const COPY_CODE_BUTTON = "Copiar código";

export const TEMPLATES: Record<TemplateKey, TemplateDef> = {
  lembrete: {
    label: "Lembrete",
    category: "UTILITY",
    body: "Olá, {{1}}. Lembrete do seu horário: {{2}} às {{3}}, {{4}}, no estabelecimento {{5}}. Você confirma?",
    example: ["Ana", "amanhã", "15:00", "Manicure", "Estúdio Bela"],
    // meta-webhook traduz estes rótulos para 1, 2 e 3
    buttons: ["Confirmar", "Remarcar", "Cancelar"],
  },
  agendamento_confirmado: {
    label: "Agendamento",
    category: "UTILITY",
    body: "Olá, {{1}}. Seu horário está marcado: {{2}} às {{3}}, {{4}}. Se precisar mudar, responda esta mensagem.",
    example: ["Ana", "dia 18/12", "15:00", "Manicure"],
  },
  remarcacao: {
    label: "Remarcação",
    category: "UTILITY",
    body: "Olá, {{1}}. Seu horário foi remarcado. Novo horário: {{2}} às {{3}}. Se não puder, responda esta mensagem.",
    example: ["Ana", "dia 19/12", "10:30"],
  },
  cancelamento: {
    label: "Cancelamento",
    category: "UTILITY",
    body: "Olá, {{1}}. Este horário foi cancelado: {{2}} às {{3}}. Se tiver dúvida, responda esta mensagem.",
    example: ["Ana", "amanhã", "15:00"],
  },
  cobranca: {
    label: "Cobrança",
    category: "UTILITY",
    body: "Olá, {{1}}. O valor pendente do seu horário é {{2}}. Pague por aqui: {{3}} e, se já pagou, desconsidere esta mensagem.",
    example: ["Ana", "R$ 30,00", "https://bubbly.com.br/p/exemplo"],
  },
  link_vencido: {
    label: "Link vencido",
    category: "UTILITY",
    body: "Olá, {{1}}. O link de pagamento deste horário venceu: {{2}} às {{3}}. Responda esta mensagem para receber outro.",
    example: ["Ana", "amanhã", "15:00"],
  },
  pacote: {
    label: "Pacote acabando",
    category: "UTILITY",
    body: "Olá, {{1}}. Saldo do seu pacote de {{2}}: {{3}} para usar. Responda esta mensagem para marcar.",
    example: ["Ana", "Manicure", "1 sessão"],
  },
  pagamento_recebido: {
    label: "Pagamento recebido",
    category: "UTILITY",
    body: "Olá, {{1}}. Recebemos seu pagamento de {{2}}. Obrigado!",
    example: ["Ana", "R$ 30,00"],
  },
  preco_alterado: {
    label: "Aviso de preço novo",
    category: "UTILITY",
    body: "Olá, {{1}}. O valor de {{2}} mudou no seu horário ({{3}} às {{4}}). Novo valor: {{5}}. Se tiver dúvida, responda esta mensagem.",
    example: ["Ana", "Manicure", "dia 18/12", "15:00", "R$ 45,00"],
  },
  aniversario: {
    label: "Aniversário",
    category: "MARKETING",
    body: "Feliz aniversário, {{1}}! Toda a equipe deseja um dia especial para você.",
    example: ["Ana"],
  },
  // A Meta fixa e traduz o texto dos modelos de autenticação: este corpo é só o que ela mostra em inglês
  codigo: {
    label: "Código do agendamento online",
    category: "AUTHENTICATION",
    body: "{{1}} is your verification code.",
    example: ["123456"],
  },
};

const KEYS = Object.keys(TEMPLATES) as TemplateKey[];

export const UTILITY_KEYS: TemplateKey[] = KEYS.filter((k) => TEMPLATES[k].category === "UTILITY");

export function templateName(k: TemplateKey): string {
  return `${PREFIX}${k}`;
}

/** null para modelo que o salão criou por conta própria na Meta. */
export function keyOfTemplate(name: string): TemplateKey | null {
  return KEYS.find((k) => templateName(k) === name) ?? null;
}

export function renderTemplate(k: TemplateKey, vars: Record<string, string>): string {
  return TEMPLATES[k].body.replace(/\{\{(\d+)\}\}/g, (_, n: string) => vars[TEMPLATE_VARS[k][Number(n) - 1]] ?? "");
}

/** Só sai aprovado e na categoria esperada: reclassificado como marketing passaria a custar mais sem aviso. */
export function isSendable(k: TemplateKey, row: { status: string; category: string | null } | undefined): boolean {
  return row?.status === "APPROVED" && row.category === TEMPLATES[k].category;
}

/** Modelo que sai no lugar de cada texto de Ajustes > Mensagens fora das 24h (respostas saem sempre com a janela aberta). */
export const TEMPLATE_OF_MESSAGE: Partial<Record<MessageKey, TemplateKey>> = {
  booking: "agendamento_confirmado",
  first: "lembrete",
  second: "lembrete",
  deposit: "cobranca",
  reschedule: "remarcacao",
  cancel: "cancelamento",
};
