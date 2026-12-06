import { formatBRL } from "@/lib/dates";

/**
 * Comprovante do sinal (plano B, sem Mercado Pago). Regras puras: o que a IA leu da imagem vira uma decisão.
 * Aprovado pelo usuário em 03/12/2026: confirma sozinho só se TUDO bater (é comprovante, valor cobre o que falta,
 * data depois do pedido, destinatário confere, ID de transação nunca usado e IA com certeza). Pago a menos = a
 * profissional decide (alerta ao abrir o app). Qualquer outra dúvida = a profissional confere.
 */

/** O que o modelo leu da imagem. `null` em cada campo = não achou. */
export type ProofReading = {
  isReceipt: boolean;
  amountCents: number | null;
  paidAt: Date | null;
  txnId: string | null;
  /** O destinatário do Pix bate com o salão/profissional? */
  payee: "yes" | "no" | "unsure";
  /** Nome de quem recebeu, como está no comprovante (para a conferência sem IA, `payeeMatches`). */
  payeeName?: string | null;
  confidence: number;
};

export type ProofReason =
  | "ai_off"
  | "mp_mode"
  | "ai_failed"
  | "no_media"
  | "not_receipt"
  | "low_confidence"
  | "amount_unknown"
  | "repeated"
  | "payee"
  | "date";

export type ProofDecision =
  | { kind: "confirm"; amountCents: number }
  | { kind: "short"; amountCents: number }
  | { kind: "unreadable"; reason: ProofReason };

/** Certeza mínima para confirmar sozinho. */
export const CONFIRM_CONFIDENCE = 0.9;
/** Certeza mínima para dizer à profissional "pagou R$ X a menos" (ela decide de qualquer jeito). */
export const SHORT_CONFIDENCE = 0.8;
/** Folga do relógio do banco/celular para a data do comprovante. */
const CLOCK_SKEW_MS = 15 * 60_000;

export function decideProof(
  r: ProofReading | null,
  ctx: {
    leftCents: number;
    earliest: Date;
    now: Date;
    txnUsed: boolean;
    failure?: "ai_off" | "mp_mode" | "ai_failed" | "no_media";
  },
): ProofDecision {
  if (!r) return { kind: "unreadable", reason: ctx.failure ?? "ai_failed" };
  if (!r.isReceipt) return { kind: "unreadable", reason: "not_receipt" };
  if (r.confidence < SHORT_CONFIDENCE) return { kind: "unreadable", reason: "low_confidence" };
  if (r.amountCents == null || r.amountCents <= 0) return { kind: "unreadable", reason: "amount_unknown" };
  // O mesmo comprovante já valeu antes (print reaproveitado): nunca confirma sozinho
  if (ctx.txnUsed) return { kind: "unreadable", reason: "repeated" };
  if (r.payee !== "yes") return { kind: "unreadable", reason: "payee" };
  const at = r.paidAt?.getTime();
  if (at == null || at < ctx.earliest.getTime() - CLOCK_SKEW_MS || at > ctx.now.getTime() + CLOCK_SKEW_MS)
    return { kind: "unreadable", reason: "date" };
  if (r.amountCents < ctx.leftCents) return { kind: "short", amountCents: r.amountCents };
  if (r.confidence < CONFIRM_CONFIDENCE) return { kind: "unreadable", reason: "low_confidence" };
  return { kind: "confirm", amountCents: r.amountCents };
}

/** Pago a menos: a cliente sabe que chegou e que a profissional confere. */
export const PROOF_RECEIVED_TEXT = "Recebi seu comprovante 💜 Vou conferir e já te confirmo por aqui.";
/** Não deu para ler (ou não é comprovante): pede desculpas e passa para a profissional. */
export const PROOF_UNREADABLE_TEXT =
  "Desculpe, não consegui fazer a leitura do comprovante 🙏 Vou acionar a profissional para conferir.";

/** O que a cliente recebe quando a decisão é da profissional (IA desligada ou sinal pelo Mercado Pago = só "recebi", sem pedir desculpas). */
export const proofAckText = (d: ProofDecision) =>
  d.kind === "short" || (d.kind === "unreadable" && (d.reason === "ai_off" || d.reason === "mp_mode"))
    ? PROOF_RECEIVED_TEXT
    : PROOF_UNREADABLE_TEXT;

/** Motivo em palavras para a profissional (no alerta). */
export const REASON_LABEL: Record<ProofReason, string> = {
  ai_off: "a leitura por IA está desligada",
  mp_mode: "o sinal é pelo Mercado Pago; confira se o pagamento caiu",
  ai_failed: "a IA não conseguiu ler a imagem",
  no_media: "a imagem não pôde ser baixada do WhatsApp",
  not_receipt: "não parece um comprovante",
  low_confidence: "a imagem não está nítida o bastante",
  amount_unknown: "não deu para ler o valor",
  repeated: "esse comprovante já foi usado antes",
  payee: "o destinatário não confere com o seu Pix",
  date: "a data do pagamento não confere",
};

/** "Pedir a diferença": o que a cliente recebe (o Pix copia e cola da diferença vai numa 2ª mensagem). */
export function differenceText(receivedCents: number, leftCents: number, pixKey?: string | null, copyPaste = false) {
  const pix = pixKey?.trim();
  return [
    `Recebi ${formatBRL(receivedCents)} do seu sinal 💜`,
    `Para confirmar, falta ${formatBRL(leftCents)}.`,
    pix ? `Pix: ${pix}` : null,
    pix && copyPaste ? "O Pix copia e cola vai na próxima mensagem." : null,
    pix ? "Pode me mandar o comprovante por aqui 😊" : "Já te passo por aqui como fazer o pagamento 😊",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Lê "30,00", "R$ 1.234,56", "30" ou um número em reais e devolve centavos (null se não der). */
export function parseCents(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null;
  if (typeof v !== "string") return null;
  const clean = v.replace(/[^\d,.]/g, "");
  if (!clean) return null;
  // Formato brasileiro: ponto de milhar e vírgula decimal
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

/** "2026-12-03T10:04" (horário de Brasília, como no comprovante) → Date. */
export function parseLocalDateTime(v: unknown): Date | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v.trim());
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "12"}:${m[5] ?? "00"}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Sufixos de razão social que não mudam quem é o destinatário. */
const COMPANY_SUFFIXES = new Set(["LTDA", "ME", "MEI", "EPP", "EIRELI", "SA", "SS"]);
/** Lado curto do "começo de nome" precisa de 2 palavras ou 10 letras: "FERNANDA" sozinho é ambíguo. */
const MIN_PREFIX_WORDS = 2;
const MIN_PREFIX_CHARS = 10;

const nameWords = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((w) => w && !COMPANY_SUFFIXES.has(w));

/** `short` é o começo de `long` em palavras inteiras, admitindo palavras coladas ("WEB CODE" x "WEBCODE SOFTWARE"). */
function startsWithWords(short: string[], long: string[]): boolean {
  const target = short.join("");
  let acc = "";
  for (const w of long) {
    acc += w;
    if (acc === target) return true;
    if (!target.startsWith(acc)) return false;
  }
  return false;
}

/**
 * O nome do destinatário no comprovante bate com o estúdio ou a profissional, sem ligar para caixa, espaços,
 * acentos ou "LTDA/ME": igual, ou um é o começo do outro em palavras inteiras, com pelo menos 2 palavras ou
 * 10 letras ("WEB CODE" x "WebCode Software"; "ANAPAU" não vale por "ANA PAULA"; "FERNANDA" não vale por
 * "Fernanda Souza"). Só desempata o "incerto" da IA: valor, data e ID único continuam valendo como antes.
 */
export function payeeMatches(name: string | null | undefined, hints: (string | null | undefined)[]): boolean {
  const got = name ? nameWords(name) : [];
  if (!got.length) return false;
  return hints.some((h) => {
    const want = h ? nameWords(h) : [];
    if (!want.length) return false;
    if (got.join("") === want.join("")) return true;
    const [short, long] = got.join("").length <= want.join("").length ? [got, want] : [want, got];
    const enough = short.length >= MIN_PREFIX_WORDS || short.join("").length >= MIN_PREFIX_CHARS;
    return enough && startsWithWords(short, long);
  });
}

/**
 * A IA às vezes fica em dúvida com "WEB CODE" x "WebCode Software": o nome lido desempata. Só o "incerto": o
 * "não" vem de chave/CPF de outra pessoa, e nome igual não vence (homônimo).
 */
export const settlePayeeByName = (r: ProofReading, hints: (string | null | undefined)[]): ProofReading =>
  r.payee === "unsure" && payeeMatches(r.payeeName, hints) ? { ...r, payee: "yes" } : r;
