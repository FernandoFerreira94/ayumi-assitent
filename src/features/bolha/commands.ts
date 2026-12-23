import type { VideoKey } from "./knowledge";

export type { VideoKey };

/** O que a mensagem pede sem precisar da IA. Decidido antes do modelo, para PARAR e ATENDENTE nunca falharem. */
export type Command =
  | { kind: "stop" }
  | { kind: "resume" }
  | { kind: "human" }
  | { kind: "video"; video: VideoKey | null }
  | { kind: "menu"; option: number };

/** Minúsculas, sem acento, sem pontuação nas pontas, espaços simples. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

const STOP = new Set(["parar", "pare", "sair", "stop", "cancelar mensagens"]);
const RESUME = new Set(["voltar", "voltar a receber"]);
const HUMAN =
  /^(atendente|humano|pessoa)$|falar com (um |uma )?(atendente|humano|humana|pessoa)|quero (um |uma )?(atendente|humano|pessoa)/;
const VIDEO = /\b(video|videos|mostra|mostrar|demonstracao|demo)\b/;

export function asksForVideo(text: string): boolean {
  return VIDEO.test(normalize(text));
}

/** Pedido que cita vídeo ou demonstração; "mostra" sozinho também descreve um problema. */
export function namesVideo(text: string): boolean {
  return /\b(video|videos|demonstracao|demo)\b/.test(normalize(text));
}

function videoKey(t: string): VideoKey | null {
  if (/\bagenda automatica\b|\bautomatic|\bia\b/.test(t)) return "agenda";
  if (/\bempresa|\bempresarial|\bequipe\b/.test(t)) return "empresa";
  if (/\bsimples\b|\bindividual\b/.test(t)) return "simples";
  return null;
}

export function detectCommand(text: string): Command | null {
  const t = normalize(text);
  if (!t) return null;
  if (STOP.has(t)) return { kind: "stop" };
  if (RESUME.has(t)) return { kind: "resume" };
  // "menu" (ou número fora da lista) = mostrar o menu inteiro: option 0
  if (t === "menu" || t === "opcoes") return { kind: "menu", option: 0 };
  if (/^\d{1,2}$/.test(t)) return { kind: "menu", option: Number(t) };
  if (HUMAN.test(t)) return { kind: "human" };
  if (VIDEO.test(t)) return { kind: "video", video: videoKey(t) };
  return null;
}
