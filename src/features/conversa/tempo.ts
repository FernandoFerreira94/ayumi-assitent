import { addDays } from "@/lib/dates";
import type { Campos, Periodo } from "./tipos";

/** Dia, hora e turno ditos em português. Puro: recebe o texto já em minúsculas e sem acento (`plano`). */
export const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA: [RegExp, number][] = [
  [/\bdom(ingo)?\b/, 0],
  [/\bseg(unda)?\b/, 1],
  [/\bterca\b/, 2],
  [/\bquarta\b/, 3],
  [/\bquinta\b/, 4],
  [/\bsexta\b/, 5],
  [/\bsab(ado)?\b/, 6],
];
const semanaDe = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const dois = (n: number) => String(n).padStart(2, "0");

/** A data existe? 31/02 não. */
function monta(a: number, m: number, d: number): string | undefined {
  const s = `${a}-${dois(m)}-${dois(d)}`;
  const t = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : undefined;
}
const longe = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b));

/** Dia e mês sem ano: a data mais perto de hoje. */
function semAno(hoje: string, m: number, d: number): string | undefined {
  const ano = Number(hoje.slice(0, 4));
  return [ano, ano + 1, ano - 1]
    .map((a) => monta(a, m, d))
    .filter((x): x is string => !!x)
    .sort((a, b) => longe(a, hoje) - longe(b, hoje))[0];
}

export function acharDia(texto: string, hoje: string): string | undefined {
  const t = plano(texto);
  if (/\bdepois de amanha\b/.test(t)) return addDays(hoje, 2);
  if (/\banteontem\b/.test(t)) return addDays(hoje, -2);
  if (/\bamanha\b/.test(t)) return addDays(hoje, 1);
  if (/\bontem\b/.test(t)) return addDays(hoje, -1);
  if (/\bhoje\b/.test(t)) return hoje;
  const barra = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
  if (barra) {
    const [d, m] = [Number(barra[1]), Number(barra[2])];
    if (barra[3]) return monta(Number(barra[3].length === 2 ? `20${barra[3]}` : barra[3]), m, d);
    return semAno(hoje, m, d);
  }
  const extenso = new RegExp(`\\b(\\d{1,2})(?:o)? de (${MESES.join("|")})\\b`).exec(t);
  if (extenso) return semAno(hoje, MESES.indexOf(extenso[2]!) + 1, Number(extenso[1]));
  const dia = /\bdia (\d{1,2})\b/.exec(t);
  if (dia) {
    const d = Number(dia[1]);
    let [a, m] = [Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7))];
    for (let i = 0; i < 13; i++) {
      const s = monta(a, m, d);
      if (s && s >= hoje) return s;
      if (++m > 12) [a, m] = [a + 1, 1];
    }
    return undefined;
  }
  for (const [re, n] of SEMANA) {
    if (!re.test(t)) continue;
    const falta = (n - semanaDe(hoje) + 7) % 7;
    if (/\bpassad[oa]\b/.test(t)) return addDays(hoje, falta - 7);
    return addDays(hoje, falta === 0 && /\b(que vem|proxim[oa])\b/.test(t) ? 7 : falta);
  }
  return undefined;
}

const NUMEROS = ["zero", "uma", "duas", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze"];
const N = `(\\d{1,2}|${NUMEROS.slice(1).join("|")})`;
const MIN = "(?: e (meia|\\d{2}))?";
const TURNO = "(?: ?(?:horas?|hrs?|hs|h))?(?: (?:da|de|a) (manha|tarde|noite))?";
const FORMAS = [
  // 15:00, 15h30
  /\b(\d{1,2}) ?[:h] ?(\d{2})\b(?: (?:da|de|a) (manha|tarde|noite))?/,
  // 15h, 3 horas e meia
  new RegExp(`\\b${N} ?(?:horas?|hrs?|hs|h)\\b${MIN}(?: (?:da|de|a) (manha|tarde|noite))?`),
  // às 3, das 9, pras duas e meia
  new RegExp(`\\b(?:as|das|pras|pelas|umas|a partir das) ${N}\\b${MIN}${TURNO}`),
  // três e meia (da tarde), 3 da tarde
  new RegExp(`\\b${N} e (meia)\\b${TURNO}`),
  new RegExp(`\\b${N}()${MIN.replace("(?: e (meia|\\d{2}))?", "")} (?:da|de) (manha|tarde|noite)\\b`),
];

const acerta = (h: number, min: number, turno?: string): string | undefined => {
  let x = h;
  if (turno && turno !== "manha" && x < 12) x += 12;
  // Ninguém atende às 3 da madrugada: de 1 a 6 sem dizer o turno é de tarde
  else if (!turno && x >= 1 && x <= 6) x += 12;
  return x >= 0 && x < 24 && min < 60 ? `${dois(x)}:${dois(min)}` : undefined;
};

export function acharHora(texto: string): string | undefined {
  const t = plano(texto);
  const meio = /\bmeio ?-?dia( e meia)?\b/.exec(t);
  if (meio) return meio[1] ? "12:30" : "12:00";
  for (const re of FORMAS) {
    const m = re.exec(t);
    if (!m) continue;
    const h = /^\d/.test(m[1]!) ? Number(m[1]) : NUMEROS.indexOf(m[1]!);
    return acerta(h, m[2] === "meia" ? 30 : Number(m[2] || 0), m[3]);
  }
  return undefined;
}

/** "14" sozinho, quando a pergunta foi a hora. */
export function horaSolta(texto: string): string | undefined {
  const m = new RegExp(`^(?:pode ser |umas |as )?${N}$`).exec(plano(texto).replace(/[.!?]/g, "").trim());
  return m ? acerta(/^\d/.test(m[1]!) ? Number(m[1]) : NUMEROS.indexOf(m[1]!), 0) : undefined;
}

export function acharTurno(texto: string): Campos["turno"] {
  const t = plano(texto).replace(/\b(bom dia|boa tarde|boa noite)\b/g, " ");
  if (/\bmanha\b/.test(t)) return "manha";
  if (/\btarde\b/.test(t) && !/\bmais tarde\b/.test(t)) return "tarde";
  return /\bnoite\b/.test(t) ? "noite" : undefined;
}

export function acharPeriodo(texto: string): Periodo | undefined {
  const t = plano(texto);
  if (/\bsemana\b/.test(t)) return "semana";
  return /\bmes\b/.test(t) ? "mes" : undefined;
}
