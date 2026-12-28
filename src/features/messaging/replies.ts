/** O que a cliente quis dizer ao responder o lembrete. */
export type Intent = "confirm" | "cancel" | "reschedule";

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

// Texto já normalizado (sem acento, minúsculo). Ordem importa: "nao vou" antes de "vou"
// "trocar de horário", "passar pra sexta", "mudar pra amanhã de tarde": o verbo sozinho não basta ("trocar de celular")
const RESCHEDULE =
  /\b(reagend\w*|remarc\w*|outro (horario|dia)|(mudar|trocar|passar) (de |o |do |meu |o meu )?(horario|dia)|(mudar|trocar|passar) (pra|para|pro) (o |a )?(segunda|terca|quarta|quinta|sexta|sabado|domingo|amanha|semana que vem|outra semana|as \d{1,2}|\d{1,2} ?(h|hr|horas?)|de (manha|tarde|noite)|manha|tarde|noite))\b/;
// "não vou/posso/consigo/dá" só cancela quando fala de ir: "não consigo achar o endereço" é outro assunto
const CANCEL =
  /\b(cancel\w*|desmarc\w*|nao (vou|posso|consigo|da)( (mais|mesmo|pra|para))*( (poder|conseguir|consegui|ir|vir|comparecer|amanha|hoje)\b|$)|nao vai dar|nao irei)\b/;
// "não dá", "não posso", "não vai dar" soltos no fim só cancelam se a mensagem for só isso (com cortesia ou desculpa):
// "esse link não dá" fala do link, não do horário
const BARE_CANCEL = /\bnao ((vou|posso|consigo|da)( (mais|mesmo))*|vai dar)$/;
const APOLOGY =
  /\b(oi|ola|bom dia|boa tarde|boa noite|infelizmente|desculp\w*|perdao|poxa|puts|ah|ai|amiga|querida|flor|moca|eu|hoje|amanha|mais|mesmo|entao|acho que)\b/g;
// Não disse "cancela", mas contou por que não vai conseguir ir ("estou na faculdade", "surgiu um imprevisto"):
// vale como pedido de remarcar. Ressalva ("chego depois", "?") continua indo para a dona ler.
const UNABLE =
  /\b((estou|to|ta|estarei|fiquei|vou ficar|vou estar) ((na|no) (faculdade|escola|aula|curso|trabalho|plantao|reuniao|hospital|medico|dentista)|em (aula|reuniao|viagem|plantao))|(surgiu|tive|tenho|apareceu) (um |uma )?(imprevisto|compromisso|emergencia|urgencia))\b/;
const CANCEL_ALL = new RegExp(CANCEL.source, "g");
// "não precisa cancelar", "não cancele", "não quero remarcar": negou a ação, então não é pedido nenhum
const NEGATED_ACTION =
  /\bnao (quero |precisa |preciso |vou |pode |va |me )?(cancel\w*|desmarc\w*|remarc\w*|reagend\w*|mudar|trocar)\b/;
// "não vou faltar": parece cancelamento pela palavra "não vou", mas é o contrário
const WILL_ATTEND = /\bnao (vou|iria) (faltar|esquecer|me esquecer|deixar de ir|perder)\b/;
const CONFIRM =
  /\b(o+k+a*y?|oks|si+m+|confirm\w*|certo|combinado|beleza|blz|pode ser|estarei|irei|vou sim|vou|claro|perfeito|fechado|fechou|ta bom|ta otimo|tudo certo|com certeza|certeza|pode deixar|pode crer|positivo|aham|uhum|isso|yes|show|top|dale|presente|ciente)\b/;
const CONFIRM_ALL = new RegExp(CONFIRM.source, "g");
// O que pode vir junto do sim sem mudar o sentido ("Ok, obrigada!", "Bom dia! Confirmo", "estarei lá")
const COURTESY =
  /\b(oi|ola|bom dia|boa tarde|boa noite|obrigad[ao]s?|brigad[ao]|grat[ao]|valeu|ate (amanha|mais|logo|la)|beijos?|bjs?|amiga|querida|flor|entao|eu|pode|la|ai|sim|amanha|hoje|tchau)\b/g;
// Ressalva, dúvida, pergunta, adiamento ou ajuste de horário: "ok, mas dá pra ser às 15h?" não é confirmação
const HEDGE =
  /\b(mas|porem|talvez|se der|se puder|acho que|nao sei|depende|duvida|atras\w*|adiantar|vou ver|deixa eu ver|te (aviso|falo|retorno|confirmo)|depois|ainda|mais (tarde|cedo)|\d+ ?(h|hr|hrs|horas?|min|minutos?))\b/;
// O número só vale sozinho ("2", "opção 2"): em "posso ir às 2?" ele é hora, não opção
const OPTION = /^(opcao |numero )?([123]|um|dois|tres)$/;
/** Menu dos avisos de 30/11 a 24/12: 1 Confirmado, 2 Reagendar, 3 Cancelar. Vale para quem responde a um deles. */
const BY_OPTION: Record<string, Intent> = {
  "1": "confirm",
  um: "confirm",
  "2": "reschedule",
  dois: "reschedule",
  "3": "cancel",
  tres: "cancel",
};
/** Ordem antiga (2 Cancelar, 3 Reagendar): vale para quem responde a um aviso enviado antes da troca. */
const BY_OPTION_LEGACY: Record<string, Intent> = { ...BY_OPTION, "2": "cancel", dois: "cancel", "3": "reschedule", tres: "reschedule" };
/** O aviso enviado usava a ordem antiga das opções? (o texto gravado na conversa diz) */
export const legacyOptions = (sentBody: string | null | undefined) => !!sentBody && /\b2 - Cancelar\b/.test(sentBody);
/** A cliente respondeu só com o número da opção ("2", "opção 2"), como nos avisos antigos com menu. */
export const isOptionReply = (raw: string) => OPTION.test(plain(raw.trim()));

// Só emojis de "sim"; tom de pele e seletores de variação não contam
const THUMBS = /^(\u{1F44D}|\u{1F44C}|✅|✔|💜|❤|\u{1F499}|\u{1F618})+$/u;
const EMOJI_NOISE = /[\u{1F3FB}-\u{1F3FF}️‍\s]/gu;

/**
 * Entende a resposta ao lembrete ("1/2/3" ou palavras do dia a dia). Só aceita quando a intenção é
 * clara: o resultado muda o status do agendamento e responde à cliente, então dúvida, negação,
 * pedido misto ("sim, cancela o outro") ou conversa voltam null e ficam para a dona ler e decidir.
 */
export function parseIntent(raw: string, legacy = false): Intent | null {
  const trimmed = raw.trim();
  if (THUMBS.test(trimmed.replace(EMOJI_NOISE, ""))) return "confirm";
  // "ñ" e "n" soltos são "não" (o "ñ" perde o til em plain)
  const t = plain(trimmed).replace(/\bn\b/g, "nao");
  // Texto longo costuma ser conversa (pergunta, recado): melhor a dona ler do que o sistema adivinhar
  if (!t || t.split(" ").length > 12) return null;
  const option = OPTION.exec(t);
  if (option) return (legacy ? BY_OPTION_LEGACY : BY_OPTION)[option[2]];
  if (NEGATED_ACTION.test(t)) return null;
  // "posso cancelar?", "você cancelou meu outro horário?": pergunta sobre cancelar não é pedido
  if (trimmed.includes("?") && /\b(cancel|desmarc)\w*/.test(t) && !/\b(remarc|reagend)\w*/.test(t)) return null;
  const doubtful = trimmed.includes("?") || HEDGE.test(t);
  if (WILL_ATTEND.test(t)) return doubtful ? null : "confirm";
  if (RESCHEDULE.test(t)) return "reschedule";
  if (UNABLE.test(t) && !doubtful) return "reschedule";
  if (BARE_CANCEL.test(t) && !/\b(cancel|desmarc)\w*/.test(t)) {
    const rest = t.replace(BARE_CANCEL, " ").replace(APOLOGY, " ").trim();
    if (rest) return null;
  }
  if (CANCEL.test(t)) {
    // "vou sim, mas cancela o outro": sem como saber a qual horário se refere
    // ("vou ter que cancelar" é só o jeito de dizer; o "vou" ali não confirma nada)
    const rest = t.replace(CANCEL_ALL, " ").replace(/\bvou (ter que|precisar)\b/g, " ");
    return CONFIRM.test(rest) ? null : "cancel";
  }
  // Qualquer "não" que sobrou ("não confirmo", "não esqueci") não é confirmação
  if (doubtful || /\bnao\b/.test(t)) return null;
  // Só confirma se a mensagem é o sim e nada mais: "vou te mandar a foto" tem "vou", mas é outro assunto
  if (!CONFIRM.test(t)) return null;
  return t.replace(CONFIRM_ALL, " ").replace(COURTESY, " ").trim() ? null : "confirm";
}

/** Só cortesia ou emoji ("obrigada!", "❤"): não muda o que a pessoa já tinha dito. */
export function isCourtesy(raw: string): boolean {
  return !plain(raw).replace(CONFIRM_ALL, " ").replace(COURTESY, " ").trim();
}

// A mensagem inteira tem que ser o pedido: "não quero sair agora" não é opt-out
const STOP =
  /^(sair|parar|pare|stop|nao quero (mais )?receber( (mensagens?|lembretes?|avisos?))?|cancelar (lembretes?|avisos?|mensagens?))$/;
const RESUME = /^(voltar|volta|quero voltar a receber( (mensagens?|lembretes?|avisos?))?)$/;

/** Cliente pediu para parar ("SAIR") ou voltar ("VOLTAR") a receber mensagens automáticas. */
export function parseOptOut(raw: string): "stop" | "resume" | null {
  const t = plain(raw);
  if (STOP.test(t)) return "stop";
  if (RESUME.test(t)) return "resume";
  return null;
}

export const OPT_OUT_TEXT =
  "Pronto, você não recebe mais lembretes automáticos por aqui. Se mudar de ideia, é só responder VOLTAR.";
export const OPT_IN_TEXT = "Pronto, os lembretes automáticos voltaram. Para parar, responda SAIR.";

/**
 * Números possíveis de um telefone brasileiro vindo do WhatsApp: o WhatsApp às vezes manda
 * celular sem o nono dígito (55 11 8765-4321), e a cliente foi cadastrada com ele (55 11 98765-4321).
 */
export function phoneCandidates(digits: string): string[] {
  const d = digits.replace(/\D/g, "");
  const out = new Set([`+${d}`]);
  const br = /^55(\d{2})(\d{8,9})$/.exec(d);
  if (br) {
    const [, ddd, n] = br;
    if (n.length === 8 && /^[6-9]/.test(n)) out.add(`+55${ddd}9${n}`);
    if (n.length === 9 && n.startsWith("9")) out.add(`+55${ddd}${n.slice(1)}`);
  }
  return [...out];
}

/**
 * Mensagem do webhook "messages.upsert" da Evolution (v2), já filtrada. `media` marca áudio, foto ou
 * figurinha sem legenda: o texto vira um rótulo ("[áudio]") para aparecer na conversa.
 */
export type InboundText = {
  /** Salão dono da mensagem (a rota já traduziu a instância da Evolution). */
  tenantId: string;
  externalId: string;
  fromMe: boolean;
  phoneDigits: string;
  text: string;
  media?: boolean;
  /** Id da mensagem que a cliente citou ao responder (resposta com citação no WhatsApp) */
  quotedId?: string | null;
  /** Foto ou PDF que a cliente mandou (pode ser o comprovante do sinal): baixado pela Evolution só se precisar */
  attachment?: {
    kind: "image" | "pdf";
    mime: string;
    /** Id para baixar o arquivo quando difere do da mensagem (Meta: media_id; Evolution baixa pelo id da mensagem). */
    externalId?: string;
  };
};

type Key = { remoteJid?: string; remoteJidAlt?: string; senderPn?: string; fromMe?: boolean; id?: string };
type Ctx = { contextInfo?: { stanzaId?: string } };
type Upsert = {
  event?: string;
  data?: {
    key?: Key;
    contextInfo?: { stanzaId?: string };
    message?: {
      conversation?: string;
      extendedTextMessage?: { text?: string } & Ctx;
      imageMessage?: { caption?: string; mimetype?: string } & Ctx;
      documentMessage?: { caption?: string; mimetype?: string; fileName?: string } & Ctx;
      documentWithCaptionMessage?: { message?: { documentMessage?: { caption?: string; mimetype?: string } & Ctx } };
      videoMessage?: { caption?: string } & Ctx;
      audioMessage?: object;
      stickerMessage?: object;
    };
  };
};

const jidDigits = (jid?: string) =>
  jid && /@s\.whatsapp\.net$/.test(jid) ? jid.split("@")[0].replace(/\D/g, "") : null;

/**
 * Tira do corpo do webhook só o que importa. Ignora grupos, status, mídia enviada pela própria dona e
 * (com `ownMedia`, essa mídia entra), contatos que só aparecem por LID (identificador sem telefone) quando não vem o número junto.
 */
export function parseUpsert(body: unknown, tenantId: string, opts: { ownMedia?: boolean } = {}): InboundText | null {
  const b = body as Upsert;
  if (!b || (b.event !== "messages.upsert" && b.event !== "MESSAGES_UPSERT")) return null;
  const key = b.data?.key;
  const m = b.data?.message;
  // Arquivo (banco que compartilha o comprovante como PDF, ou foto enviada "como documento" no WhatsApp):
  // vale PDF e imagem; outros arquivos seguem ignorados
  const doc = m?.documentMessage ?? m?.documentWithCaptionMessage?.message?.documentMessage;
  const docMime = doc?.mimetype?.split(";")[0].trim().toLowerCase() ?? "";
  const pdf = docMime === "application/pdf" ? doc : undefined;
  const docImage = docMime.startsWith("image/") ? doc : undefined;
  const image = m?.imageMessage ?? docImage;
  const text =
    m?.conversation ??
    m?.extendedTextMessage?.text ??
    image?.caption ??
    m?.videoMessage?.caption ??
    pdf?.caption;
  const fromMe = key?.fromMe === true;
  const mediaLabel = m?.audioMessage
    ? "[áudio]"
    : image
      ? "[foto]"
      : m?.videoMessage
        ? "[vídeo]"
        : m?.stickerMessage
          ? "[figurinha]"
          : pdf
            ? "[documento]"
            : null;
  const attachment =
    fromMe || !(image || pdf)
      ? undefined
      : image
        ? { kind: "image" as const, mime: image.mimetype || "image/jpeg" }
        : { kind: "pdf" as const, mime: "application/pdf" };
  // `ownMedia`: o número de suporte também quer saber da mídia que o dono manda pelo celular
  const media = !text?.trim() && !!mediaLabel && (!fromMe || opts.ownMedia === true);
  if (!key?.id || (!text?.trim() && !media)) return null;
  const phoneDigits = jidDigits(key.remoteJid) ?? jidDigits(key.remoteJidAlt) ?? jidDigits(key.senderPn);
  if (!phoneDigits) return null;
  // Resposta com citação: a Evolution manda o id citado no contextInfo (do dado ou da própria mensagem)
  const quotedId =
    b.data?.contextInfo?.stanzaId ??
    m?.extendedTextMessage?.contextInfo?.stanzaId ??
    image?.contextInfo?.stanzaId ??
    m?.videoMessage?.contextInfo?.stanzaId ??
    pdf?.contextInfo?.stanzaId ??
    null;
  const base = {
    tenantId,
    externalId: key.id,
    fromMe,
    phoneDigits,
    ...(quotedId ? { quotedId } : {}),
    ...(attachment ? { attachment } : {}),
  };
  return media ? { ...base, text: mediaLabel!, media: true } : { ...base, text: text!.trim() };
}
