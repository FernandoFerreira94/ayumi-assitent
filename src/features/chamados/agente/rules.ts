// Tipos e regras puras do agente que investiga os chamados.
import { z } from "zod";
import type { TicketReason } from "../rules";
import type { Findings } from "./findings";

export type RunResult = "resolvido" | "falta_dado" | "nada_errado" | "defeito" | "so_equipe";
/** Lista fechada de consertos: o modelo escolhe só o nome. */
export type Fix = "reenviar_confirmacoes" | "link_senha";
export type TicketFacts = {
  id: string;
  number: number;
  tenantId: string | null;
  phone: string | null;
  openedBy: string | null;
  source: "whatsapp" | "app";
  reason: TicketReason | null;
  title: string;
};

export type Diagnosis = { result: RunResult; cause: string; draft: string | null; fix: Fix | null };

/** Assuntos que só a equipe responde: sem resposta sugerida nem conserto. */
export const TEAM_ONLY: ReadonlySet<TicketReason> = new Set<TicketReason>([
  "dinheiro",
  "cancelamento",
  "exclusao",
  "reembolso",
  "reclamacao",
  "pediu_pessoa",
]);

const RESULTS = ["resolvido", "falta_dado", "nada_errado", "defeito", "so_equipe"] as const satisfies readonly RunResult[];
const FIXES = ["reenviar_confirmacoes", "link_senha"] as const satisfies readonly Fix[];

const SUBJECTS = [...TEAM_ONLY, "outro"] as const;

/**
 * Formato que a API garante na resposta final. O modelo escreve na ordem das propriedades: a causa vem antes do
 * resultado para a decisão sair dela.
 */
export const DIAGNOSIS_SCHEMA = {
  type: "object",
  properties: {
    assunto: { type: "string", enum: SUBJECTS },
    causa: { type: "string" },
    resultado: { type: "string", enum: RESULTS },
    conserto: { anyOf: [{ type: "string", enum: FIXES }, { type: "null" }] },
    resposta: { type: "string" },
  },
  required: ["assunto", "causa", "resultado", "conserto", "resposta"],
  additionalProperties: false,
};

/** O formato garantido não garante a caixa das letras. */
const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v);

/** Saída do modelo, validada com zod. */
export const modelDiagnosis = z.object({
  /** O que o modelo leu na conversa; chamado aberto pelo app não tem motivo gravado. */
  assunto: z.preprocess(lower, z.enum(SUBJECTS)),
  resultado: z.preprocess(lower, z.enum(RESULTS)),
  causa: z.string().trim().min(1),
  resposta: z.string().nullish().transform((v) => v?.trim() ?? ""),
  conserto: z.preprocess(lower, z.enum(FIXES).nullish()).transform((v) => v ?? null),
});
export type ModelDiagnosis = z.infer<typeof modelDiagnosis>;

const CAUSE_MAX = 300;
export const DRAFT_MAX = 900;
const UNCHECKED = "Não consegui conferir tudo. ";

/** Valor em dinheiro numa resposta. "reais" como adjetivo também cai aqui: na dúvida, é com a equipe. */
const MONEY = /R\$|\bBRL\b|\breais\b|\bcentavos?\b|\d\s*(?:real|contos?|pilas?)(?!\p{L})/iu;

/**
 * Sem travessão: faixa (entre números, ou colado entre palavras) vira hífen, no começo da linha é item de lista,
 * na pontuação é vírgula.
 */
export function plainDashes(text: string): string {
  return text
    .replace(/(?<=\d(?:h|min|%)?)[ \t]*[—–][ \t]*(?=\d)/g, "-")
    .replace(/(?<=[\p{L}\p{N}%])[—–](?=[\p{L}\p{N}])/gu, "-")
    .replace(/^[ \t]*[—–]/gm, "-")
    .replace(/,?[ \t]*[—–][ \t]*/g, ", ");
}

/** Corta no último espaço, para não partir palavra nem endereço; texto sem espaço é cortado no limite. */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const space = text.slice(0, max + 1).search(/\s\S*$/);
  return text.slice(0, space > max / 2 ? space : max).trimEnd();
}

/** "WhatsApp (está) desconectado" no presente; o que veio depois de "não", "se" ou "quando" não afirma nada. */
const SAYS_OFF = /(?<!\bnao )(?<!\b(?:se|quando|caso)\b[^,]{0,40})\b(?:esta|segue|continua|ficou|aparece como) (?:ainda )?desconectad/;
/** Sem verbo ("WhatsApp do salão desconectado"). Depois de preposição é o motivo de uma falha que já passou. */
const BARE_OFF = /(?<!\b(?:por|com|de|do|pelo)(?: o)? )(?<!\b(?:se|quando|caso)\b[^,]{0,40})\bwhatsapp(?: do(?: seu)? (?:salao|estudio))?(?: agora| ainda)?:? desconectad/;

/** A afirmação é do chamado, e a frase só a repete ("o chamado diz que…", "segundo a cliente"). */
const ATTRIBUTED =
  /\b(?:segundo|conforme|de acordo com) (?:o |a )?(?:chamado|mensagem|cliente|texto)\b|\b(?:chamado|mensagem|cliente|texto|quem abriu)\b.{0,60}?\b(?:diz|dizia|dizendo|disse|afirma|afirmando|alega|alegando|escreveu|menciona|informa|relata)\b[^,]{0,10}?(?:\bque\b|:)/;

function saysOff(sentence: string): boolean {
  const s = sentence.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const claim =
    (/\b(?:whatsapp|numero)\b/.test(s) && SAYS_OFF.exec(s)) ||
    // Numa frase sobre falha ("falhou, WhatsApp desconectado") é história, não o estado de agora
    (!/\bfalh/.test(s) && BARE_OFF.exec(s));
  // Depois de um "mas" a frase volta a ser de quem escreve
  return !!claim && !ATTRIBUTED.test(s.slice(0, claim.index).split(/\bmas\b/).at(-1)!);
}

/** A frase que diz que o WhatsApp está desconectado com a conferência dizendo conectado; `null` = nenhuma. */
export function contradiction(texts: string[], f: Findings | null): string | null {
  if (!f?.whatsapp.ok || f.whatsapp.state !== "conectado") return null;
  return texts.flatMap((t) => t.split(/[.;!?\n]+(?=\s|$)/)).find(saysOff)?.trim() ?? null;
}

function fixAllowed(fix: Fix, f: Findings | null, provenOwner: boolean): boolean {
  // Sem salão, nenhum conserto
  if (!f) return false;
  if (fix === "link_senha") return provenOwner;
  return f.resendable.ok && f.resendable.count > 0 && f.whatsapp.ok && f.whatsapp.state === "conectado";
}

/** A última palavra é do código: o que o modelo pediu passa só se as conferências sustentam. */
export function settle(raw: ModelDiagnosis, t: TicketFacts, f: Findings | null, provenOwner: boolean): Diagnosis {
  const teamOnly =
    (t.reason !== null && TEAM_ONLY.has(t.reason)) ||
    raw.assunto !== "outro" ||
    raw.resultado === "so_equipe" ||
    MONEY.test(raw.resposta);
  const causa = plainDashes(raw.causa);
  if (teamOnly) return { result: "so_equipe", cause: cut(causa, CAUSE_MAX), draft: null, fix: null };

  // Conserto negado leva junto a resposta, que falaria de algo que não vai acontecer
  const denied = raw.conserto !== null && !fixAllowed(raw.conserto, f, provenOwner);
  const result = denied ? "nada_errado" : raw.resultado;
  const draft = denied ? "" : cut(plainDashes(raw.resposta).trim(), DRAFT_MAX);
  if (!draft && result !== "nada_errado") throw new Error("diagnosis_without_reply");

  const unchecked = result === "nada_errado" && !!f && Object.values(f).some((c) => !c.ok);
  return {
    result,
    cause: cut(unchecked ? UNCHECKED + causa : causa, CAUSE_MAX),
    draft: draft || null,
    // Conserto só é aprovado junto de uma mensagem
    fix: draft ? raw.conserto : null,
  };
}
