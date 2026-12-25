import { depositWord } from "@/features/appointments/reservation";
import { mapsUrl } from "@/features/salon/address";
import { sessionMessageLine } from "@/features/wallet/session-use";
import { addDays, formatBRL, formatTime, todayStr } from "@/lib/dates";

/**
 * Textos que o Bubbly manda pelo WhatsApp: ao agendar, no 1º e 2º aviso, ao remarcar e ao cancelar. A dona edita os três em
 * Ajustes; as {chaves} viram os dados do horário. Arquivo sem banco para a prévia em Ajustes rodar no navegador.
 */

/**
 * Mensagem ao agendar (sai ao criar o agendamento). Diz "agendado", não "confirmado": quem confirma é a cliente,
 * no 1º aviso. Sem endereço cadastrado, as linhas 📍/🗺️ somem.
 */
export const DEFAULT_BOOKING =
  "Oi! Seu horário de {servico} está agendado ✅\n📅 {dia}\n🕒 {hora}\n🗺️ {mapa}";
/** Ao agendar com sinal pedido: o horário fica reservado e o sinal confirma (o bloco do sinal vem logo abaixo). */
export const DEFAULT_BOOKING_DEPOSIT =
  "Oi! Reservei seu horário de {servico} ✅\n📅 {dia}\n🕒 {hora}\n🗺️ {mapa}";
/**
 * 1º aviso: um texto só para todas. O fim é do app: quem não confirmou recebe "Pode me confirmar?" e o CHANGE_HINT;
 * quem já confirmou (ou tem sinal pendente) recebe só o texto, sem despedida.
 */
export const DEFAULT_REMINDER = "Oi! Passando para lembrar do seu horário de {servico} {dia} às {hora} 😊";
/** 2º aviso: mesmo jeito do 1º (o fim muda sozinho conforme a cliente já confirmou). */
export const DEFAULT_SECOND = "Oi! Passando para lembrar do seu horário de {servico} {dia} às {hora} 😊";
/** Fim automático dos avisos para quem ainda não confirmou (antes do CHANGE_HINT). */
export const ASK_TAIL = "Pode me confirmar?";

export const TEMPLATE_MAX = 600;
export const REMINDER_VARS = [
  "nome",
  "servico",
  "dia",
  "hora",
  "valor",
  "estabelecimento",
  "salao",
  "endereco",
  "mapa",
  "profissional",
  "sinal",
] as const;
type Var = (typeof REMINDER_VARS)[number];

/**
 * Fecha todo aviso que pede confirmação: a cliente responde com as palavras dela, sem menu numerado (24/12). Quem lê é
 * `messaging/replies.parseIntent` e a IA; o número sozinho segue valendo para quem responde a um aviso antigo.
 */
export const CHANGE_HINT = "Se precisar remarcar ou cancelar, é só me dizer por aqui.";

/** Pedido de confirmação no fim de uma mensagem que vale como 1º aviso (agendamento ou remarcação em cima da hora). */
export function withConfirmAsk(body: string): string {
  // Texto da dona que já pergunta não ganha outra pergunta
  const ask = body.trimEnd().endsWith("?") ? CHANGE_HINT : `${ASK_TAIL} ${CHANGE_HINT}`;
  return `${body}\n\n${ask}`;
}

/** Como a cliente é chamada: só o primeiro nome ("Maria") ou o nome inteiro salvo no contato. */
export function clientCall(name: string, fullName = false): string {
  const n = name.trim().replace(/\s+/g, " ");
  return fullName ? n : n.split(" ")[0];
}

/** "hoje", "amanhã" ou "dia 12/11", no fuso do estúdio (avisos). */
function dayWord(startsAt: Date, now: Date): string {
  const day = todayStr(startsAt);
  const today = todayStr(now);
  if (day === today) return "hoje";
  if (day === addDays(today, 1)) return "amanhã";
  return `dia ${day.slice(8)}/${day.slice(5, 7)}`;
}

/** "amanhã, dia 11/11" ou "quarta-feira, dia 11/11" (mensagem de agendamento). */
function dayLabel(startsAt: Date, now: Date): string {
  const day = todayStr(startsAt);
  const today = todayStr(now);
  const dm = `${day.slice(8)}/${day.slice(5, 7)}`;
  if (day === today) return `hoje, dia ${dm}`;
  if (day === addDays(today, 1)) return `amanhã, dia ${dm}`;
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" }).format(startsAt);
  return `${weekday}, dia ${dm}`;
}

/**
 * Texto com {dia} e "hoje"/"amanhã" escritos à mão: o {dia} já vira essa palavra ("é hoje: hoje às 9h"), e no aviso
 * da véspera um "hoje" fixo fica errado. A Central avisa a dona.
 */
export const repeatsDayWord = (template: string) =>
  /\{dia\}/.test(template) && /(^|[^\p{L}])(hoje|amanh[ãa])(?![\p{L}])/iu.test(template);

/** "amanhã às 14:00" ou "dia 20/11 às 09:30": o horário nas respostas automáticas, sem deixar dúvida. */
export const slotLabel = (startsAt: Date, now: Date) => `${dayWord(startsAt, now)} às ${formatTime(startsAt)}`;

export type MessageData = {
  client: string;
  service: string;
  startsAt: Date;
  priceCents?: number | null;
  /** Sinal pedido que ainda falta (centavos) e a chave Pix do salão: na mensagem de agendamento e nos avisos */
  deposit?: {
    cents: number;
    pixKey?: string | null;
    copyPaste?: boolean;
    payUrl?: string | null;
    /** O pedido cobre o total do atendimento: os textos dizem "pagamento" no lugar de "sinal" */
    full?: boolean;
    /** O link sai só nesse dia (agendado): a mensagem avisa quando chega, sem Pix nem link */
    laterAt?: Date | null;
    /** Reserva do link público pagando no Pix: até quando o horário fica guardado */
    holdUntil?: Date | null;
  } | null;
  /** Horário já confirmado: o aviso de sinal não diz "ainda não foi confirmado" nem ameaça liberar o horário */
  confirmed?: boolean;
  /** Já pago ao agendar ("Já recebi"): vira uma linha "✅ Sinal recebido" / "✅ Pagamento recebido" */
  paid?: { cents: number; full: boolean } | null;
  /** Sessão de pacote deste horário ("3 de 6"): vira uma linha sutil (Ajustes > Mensagens liga/desliga) */
  session?: { n: number; total: number } | null;
  /** Nome da profissional do atendimento para {profissional}; vazio/ausente no salão com uma só (ver professionalLabel) */
  professional?: string | null;
};
export type SalonMessageOpts = {
  template?: string | null;
  name?: string | null;
  fullName?: boolean;
  /** Linha pronta do endereço do estúdio (Ajustes > Endereço); vazio = {endereco} e {mapa} somem */
  address?: string | null;
  /** Link curto do mapa do estúdio (features/salon/map-link); vazio = link do Google Maps com o endereço */
  mapUrl?: string | null;
};

/**
 * O nome da profissional só entra nas mensagens quando o salão tem 2 ou mais (D13): com uma só (Individual),
 * dizer "com a Ana" para a cliente da Ana é ruído, e a chave vira texto vazio.
 */
export function professionalLabel(name: string | null | undefined, teamSize: number): string {
  return teamSize >= 2 ? (name?.trim() ?? "") : "";
}

/** Tira a chave {profissional} do modelo sem deixar vírgula, dois-pontos ou espaço duplo no lugar dela. */
function withoutProfessional(template: string): string {
  return template
    .replace(/^[^\n{}]{0,30}:[ \t]*\{profissional\}[ \t]*(\r?\n|$)/gm, "") // linha "Profissional: {profissional}"
    .replace(/^[ \t]*\{profissional\}[ \t]*[,;:–—-]?[ \t]*/gm, "")
    .replace(/[ \t]*[,;:–—-]?[ \t]*\{profissional\}/g, "");
}

/**
 * Variáveis do horário para o modelo da Meta (messaging/notice.ts). `data` é "hoje"/"amanhã"/"dia 12/11" no lembrete
 * ("... {data} às {hora}") e "amanhã, dia 11/11" nos demais avisos.
 */
export function noticeVars(
  a: Pick<MessageData, "client" | "service" | "startsAt">,
  now: Date,
  salon: Pick<SalonMessageOpts, "name" | "fullName"> = {},
  day: "word" | "label" = "label",
): Record<"nome" | "data" | "hora" | "servico" | "salao", string> {
  return {
    nome: clientCall(a.client, salon.fullName),
    data: day === "word" ? dayWord(a.startsAt, now) : dayLabel(a.startsAt, now),
    hora: formatTime(a.startsAt),
    servico: a.service,
    salao: salon.name?.trim() || "",
  };
}

/** Sem endereço cadastrado, a linha que só tinha {endereco}/{mapa} (e emoji/pontuação) sai inteira. */
function dropEmptyAddressLines(template: string, address: string): string {
  if (address) return template;
  return template
    .split("\n")
    .filter((l) => !/\{(endereco|mapa)\}/.test(l) || /[\p{L}\p{N}]/u.test(l.replace(/\{(endereco|mapa)\}/g, "")))
    .join("\n");
}

/**
 * {agenda} era o lugar do link "Salve na sua agenda", que saiu das mensagens (26/11). Textos já salvos com a chave
 * perdem a linha que só tinha ela; no meio de uma frase, a chave some.
 */
function dropAgendaKey(template: string): string {
  return template
    .split("\n")
    .filter((l) => !/\{agenda\}/.test(l) || /[\p{L}\p{N}]/u.test(l.replace(/\{agenda\}/g, "")))
    .join("\n")
    .replace(/[ \t]*\{agenda\}/g, "")
    .replace(/\n{3,}/g, "\n\n");
}

function fill(rawTemplate: string, a: MessageData, salon: SalonMessageOpts, day: string): string {
  const address = salon.address?.trim() || "";
  const professional = a.professional?.trim() ?? "";
  const cleaned = dropEmptyAddressLines(dropAgendaKey(rawTemplate), address);
  const template = professional ? cleaned : withoutProfessional(cleaned);
  const values: Record<Var, string> = {
    nome: clientCall(a.client, salon.fullName),
    servico: a.service,
    dia: day,
    hora: formatTime(a.startsAt),
    valor: a.priceCents == null ? "" : formatBRL(a.priceCents),
    estabelecimento: salon.name?.trim() || "",
    // chave antiga, mantida para textos já salvos com {salao}
    salao: salon.name?.trim() || "",
    endereco: address,
    mapa: address ? salon.mapUrl || mapsUrl(address) : "",
    profissional: professional,
    sinal: a.deposit?.cents ? formatBRL(a.deposit.cents) : "",
  };
  return template
    .replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? values[key as Var] : whole))
    .replace(/[ \t]+$/gm, "")
    .trim();
}

/**
 * Pedido do sinal: valor e Pix. Vai sempre (mesmo com texto editado), no fim da mensagem de agendamento.
 * Com o Mercado Pago (`payUrl`): o link da página de pagamento no lugar da chave, e o horário confirma sozinho.
 */
export function depositLines(
  cents: number,
  pixKey?: string | null,
  copyPaste = false,
  payUrl?: string | null,
  full = false,
  holdUntil?: Date | null,
): string {
  const ask = `Para confirmar, falta só o ${depositWord(full).noun} de ${formatBRL(cents)}.`;
  if (payUrl)
    return [
      ask,
      `Pague por Pix ou cartão: ${payUrl}`,
      "O horário confirma sozinho quando o pagamento cair 😊",
    ].join("\n");
  const pix = pixKey?.trim();
  return [
    ask,
    pix ? `Pix: ${pix}` : null,
    pix && copyPaste ? "O Pix copia e cola vai na próxima mensagem." : null,
    // Sem chave nada se promete: o worker manda a forma de pagar sozinho quando ela existir (pay-instructions)
    pix ? "Pode me mandar o comprovante por aqui 😊" : null,
    holdUntil ? `O horário fica guardado até ${formatTime(holdUntil)}.` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** "qua, 9/12": dia curto do link agendado, no fuso do estúdio. */
function shortDayLabel(at: Date): string {
  const day = todayStr(at);
  const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" })
    .format(at)
    .replace(".", "");
  return `${wd}, ${Number(day.slice(8))}/${day.slice(5, 7)}`;
}

/**
 * Link do pagamento agendado: a reserva sai na hora sem link nem Pix, só dizendo o dia em que ele chega.
 * `_now` fica na assinatura do plano (o texto de hoje sempre escreve o dia).
 */
export function depositLaterLines(cents: number, linkAt: Date, _now: Date, full = false): string {
  return [
    `O link para o ${depositWord(full).noun} de ${formatBRL(cents)} chega na ${shortDayLabel(linkAt)}.`,
    "Com ele pago, seu horário fica confirmado.",
  ].join("\n");
}

/** Pago ao agendar: uma linha só, depois do texto. */
const paidLine = (p: { cents: number; full: boolean }) =>
  p.full ? "✅ Pagamento recebido." : `✅ Sinal de ${formatBRL(p.cents)} recebido.`;

/** Sessão do pacote: uma linha curta depois do texto (sem valor nem nome do pacote), mesmo com texto editado. */
const withSession = (template: string, a: MessageData) =>
  a.session ? `${template}\n\n${sessionMessageLine(a.session)}` : template;

/** Mensagem ao agendar. Não pede resposta: quem pergunta são os avisos. */
export function bookingText(a: MessageData, now: Date, salon: SalonMessageOpts = {}): string {
  const pending = !!a.deposit?.cents;
  // Texto padrão com sinal pendente diz "Reservei" (quem confirma é o sinal); texto da dona é respeitado
  const base = withSession(salon.template?.trim() || (pending ? DEFAULT_BOOKING_DEPOSIT : DEFAULT_BOOKING), a);
  const d = a.deposit;
  const template = pending
    ? `${base}\n\n${d!.laterAt ? depositLaterLines(d!.cents, d!.laterAt, now, d!.full) : depositLines(d!.cents, d!.pixKey, d!.copyPaste, d!.payUrl, d!.full, d!.holdUntil)}`
    : a.paid?.cents
      ? `${base}\n\n${paidLine(a.paid)}`
      : base;
  return fill(template, a, salon, dayLabel(a.startsAt, now));
}

/** Texto salvo antes de 30/11 terminava em "Pode me confirmar?": o app tira só na hora de montar (o salvo não muda). */
const ASK_END = /[ \t]*\n*[ \t]*pode me confirmar\s*\?*\s*$/i;

/**
 * Lembrete (1º e 2º aviso): o texto igual para todas e o fim do app. Quem ainda não confirmou recebe
 * "Pode me confirmar?" e o convite para remarcar ou cancelar por ali (sempre, mesmo com texto da dona).
 * Quem já confirmou (ou tem sinal pendente) recebe só o texto, sem despedida do app (30/11: a dona pediu mensagem
 * direta, sem "com carinho"; antes a despedida do app saía junto da dela). Sinal pendente só lembra o horário, sem
 * cobrar o sinal nem pedir confirmação: quem confirma é o sinal, e a dona pode já ter recebido sem marcar no app.
 */
function reminderBody(
  raw: string | null | undefined,
  fallback: string,
  a: MessageData,
  now: Date,
  salon: SalonMessageOpts,
  confirmed: boolean,
) {
  const ask = !confirmed && !a.deposit?.cents;
  const own = (raw?.trim() || fallback).replace(ASK_END, "").trimEnd();
  // Texto que já pergunta ("confirma às 14h?") não ganha outra pergunta; o convite vem do mesmo jeito
  const tail = ask && !own.endsWith("?") ? ASK_TAIL : "";
  const text = fill(own, a, salon, dayWord(a.startsAt, now));
  // Texto de uma linha: o fim vai na mesma frase; texto em várias linhas: numa linha própria
  const withTail = !tail ? text : text.includes("\n") ? `${text}\n${tail}` : `${text} ${tail}`;
  const body = a.session ? `${withTail}\n\n${sessionMessageLine(a.session)}` : withTail;
  return ask ? `${body}\n\n${CHANGE_HINT}` : body;
}

/**
 * Sinal pendente (03/12): no lugar do 1º e do 2º aviso, quem tem sinal pedido e ainda não pago recebe que o horário
 * está só reservado, quanto falta e como pagar. Nunca "Passando para lembrar" (a cliente achava que estava garantido)
 * e nunca pede confirmação: quem confirma é o sinal. Como pagar é automático: link do Mercado Pago ou a chave Pix.
 */
export const DEFAULT_DEPOSIT_DUE =
  "Oi! Seu horário de {servico} {dia} às {hora} está reservado, mas ainda não foi confirmado: falta o sinal de {sinal}.\nSem o sinal, o horário pode ser liberado para outra pessoa.";

/** Mesmo aviso quando o pedido cobre o total: "pagamento" no lugar de "sinal". Texto da dona não muda. */
export const DEFAULT_DEPOSIT_DUE_FULL =
  "Oi! Seu horário de {servico} {dia} às {hora} está reservado, mas ainda não foi confirmado: falta o pagamento de {sinal}.\nSem o pagamento, o horário pode ser liberado para outra pessoa.";

/** Sinal pedido depois que o horário já estava confirmado (nada de "reservado" nem de liberar o horário). */
export const DEFAULT_DEPOSIT_DUE_CONFIRMED =
  "Oi! Seu horário de {servico} {dia} às {hora} está confirmado. Falta só o {palavra} de {sinal}.";

/** Como pagar, depois do texto do sinal pendente (fora do texto editável). */
export function depositDueLines(d: NonNullable<MessageData["deposit"]>, confirmed = false): string {
  if (d.payUrl)
    return [
      `Pague por Pix ou cartão: ${d.payUrl}`,
      confirmed ? "Assim que o pagamento cair, eu registro por aqui." : "O horário confirma sozinho quando o pagamento cair.",
    ].join("\n");
  const pix = d.pixKey?.trim();
  return pix ? [`Pix: ${pix}`, "Depois é só mandar o comprovante por aqui."].join("\n") : "";
}

/** Aviso de sinal pendente (Central: "Sinal pendente"). `salon.template` = o texto da dona para esta mensagem. */
export function depositDueText(a: MessageData, now: Date, salon: SalonMessageOpts = {}): string {
  // Confirmado: texto próprio (o da dona fala de reserva e de liberar o horário, o que não vale aqui)
  if (a.confirmed) {
    const word = depositWord(a.deposit?.full === true).noun;
    const t = fill(DEFAULT_DEPOSIT_DUE_CONFIRMED.replace("{palavra}", word), a, salon, dayWord(a.startsAt, now));
    const how = a.deposit?.cents ? depositDueLines(a.deposit, true) : "";
    return how ? `${t}\n\n${how}` : t;
  }
  const standard = a.deposit?.full ? DEFAULT_DEPOSIT_DUE_FULL : DEFAULT_DEPOSIT_DUE;
  const text = fill(salon.template?.trim() || standard, a, salon, dayWord(a.startsAt, now));
  const how = a.deposit?.cents ? depositDueLines(a.deposit) : "";
  return how ? `${text}\n\n${how}` : text;
}

/** O aviso deste horário vira o de sinal pendente: falta sinal e o horário ainda não foi confirmado. */
export const isDepositDue = (a: Pick<MessageData, "deposit">, confirmed: boolean) => !confirmed && !!a.deposit?.cents;

/** 1º aviso (pede a confirmação a quem ainda não confirmou). */
export function reminderText(a: MessageData, now: Date, salon: SalonMessageOpts = {}, confirmed = false): string {
  return reminderBody(salon.template, DEFAULT_REMINDER, a, now, salon, confirmed);
}

/**
 * 2º aviso: lembrete perto do horário. Quem ainda não confirmou recebe o pedido de confirmação no fim; quem já
 * confirmou recebe só o lembrete (com o padrão do app, sem o "Pode me confirmar?"). Nunca cancela sozinho.
 */
export function secondReminderText(a: MessageData, now: Date, salon: SalonMessageOpts = {}, confirmed = false): string {
  return reminderBody(salon.template, DEFAULT_SECOND, a, now, salon, confirmed);
}

/** Aviso de remarcação (sai quando a dona muda o dia/horário). Sem endereço cadastrado, a linha 📍 some. */
export const DEFAULT_RESCHEDULE =
  "Oi! Seu horário de {servico} foi remarcado ✅\n📅 {dia}\n🕒 {hora}\n🗺️ {mapa}\n\nQualquer dúvida, é só me chamar!";

/** Aviso de remarcação. Não pede resposta (o lembrete do horário novo pede). */
export function rescheduleText(
  a: MessageData & { paidCents?: number },
  now: Date,
  salon: SalonMessageOpts = {},
): string {
  const raw = salon.template?.trim() || DEFAULT_RESCHEDULE;
  // Já pagou algo (sinal): avisa que continua valendo
  const template = a.paidCents ? `${raw}\n\nO que você já pagou continua valendo para o novo horário.` : raw;
  return fill(template, a, salon, dayLabel(a.startsAt, now));
}

/** Aviso de cancelamento (quando a dona deixa "Avisar a cliente" ligado). Não pede resposta. */
export const DEFAULT_CANCEL =
  "Oi! Seu horário de {servico} ({dia}, às {hora}) foi cancelado. Se quiser marcar outro dia, é só me chamar.";

/** Linha automática quando o que a cliente pagou virou crédito (nunca fala de sinal retido: isso é conversa da dona). */
export const creditLine = (cents: number) =>
  `O valor de ${formatBRL(cents)} que você já tinha pago ficou como crédito para o seu próximo horário.`;

export function cancelText(a: MessageData & { creditCents?: number }, now: Date, salon: SalonMessageOpts = {}): string {
  const body = fill(salon.template?.trim() || DEFAULT_CANCEL, a, salon, dayLabel(a.startsAt, now));
  return a.creditCents ? `${body}\n\n${creditLine(a.creditCents)}` : body;
}

/** Sinal recebido (a dona marcou "Sinal recebido" com "Avisar a cliente" ligado). Confirma o horário; não pede resposta. */
export function depositReceivedText(a: MessageData & { receivedCents: number; full?: boolean }, now: Date): string {
  return `Recebi seu ${depositWord(a.full === true).noun} de ${formatBRL(a.receivedCents)} ✅\nSeu horário de ${a.service} ${slotLabel(a.startsAt, now)} está confirmado.`;
}

/** Respostas a quem confirma, remarca ou cancela (Ajustes > Mensagens > Respostas da cliente): sem nome e na 1ª pessoa, como os avisos. */
export type ReplyKind = "confirm" | "reschedule" | "cancel";
export const DEFAULT_REPLY: Record<ReplyKind, string> = {
  confirm: "Prontinho! Seu horário de {dia} às {hora} está confirmado.",
  reschedule:
    "Recebi seu pedido para remarcar o horário de {dia} às {hora}. Tem algum dia ou horário de preferência? Me diga aqui que eu verifico.",
  cancel: "Recebi seu pedido para cancelar o horário de {dia} às {hora}. Já te chamo por aqui para finalizarmos.",
};
export type ReplyTemplates = Partial<Record<ReplyKind, string | null>>;

/**
 * Única resposta automática à resposta do aviso. Confirmar agradece; cancelar ou remarcar não muda nada sozinho:
 * diz que recebeu o pedido e que a dona continua a conversa. {dia} = "hoje", "amanhã" ou "dia 12/11".
 */
export function replyText(
  kind: ReplyKind,
  a: Pick<MessageData, "startsAt"> & Partial<MessageData>,
  now: Date,
  salon: SalonMessageOpts & { replies?: ReplyTemplates } = {},
): string {
  const template = salon.replies?.[kind]?.trim() || DEFAULT_REPLY[kind];
  return fill(template, { client: a.client ?? "", service: a.service ?? "", ...a }, salon, dayWord(a.startsAt, now));
}
