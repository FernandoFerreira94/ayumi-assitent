import { normalize } from "@/features/search/match";

/** O que a IA escreve só aparece se for comentário: sem número, sem promessa e sem falar dela mesma. */
const PROMESSA =
  /\b(agendei|marquei|cancelei|desmarquei|remarquei|avisei|enviei|mandei|lancei|cadastrei|apaguei|paguei|salvei|registrei|confirmei|resolvi|vou (marcar|agendar|cancelar|desmarcar|remarcar|avisar|enviar|mandar|lancar|cadastrar|apagar|ligar|cobrar)|ja esta|ta feito|esta feito|tudo certo|pronto|agendad[oa]|marcad[oa]|cancelad[oa]|confirmad[oa]|enviad[oa])\b/;
const TECNOLOGIA = /\b(ia|inteligencia artificial|modelo|haiku|claude|anthropic|openai|gpt|chatgpt|prompt|instruc(ao|oes)|robo|sistema operacional|linguagem)\b/;
const COMENTARIO = 80;
const PAPO = 200;

export function reacaoBoa(t: unknown, papo: boolean): string | undefined {
  if (typeof t !== "string") return undefined;
  const s = t.trim().replace(/\s+/g, " ");
  const n = normalize(s);
  if (!n || s.length > (papo ? PAPO : COMENTARIO)) return undefined;
  if (/[\d%$<>{}[\]`]|https?:|www\.|\.com|[—–]/.test(s)) return undefined;
  return PROMESSA.test(n) || TECNOLOGIA.test(n) ? undefined : s;
}
