import { CATALOG, type SearchItem } from "./catalog";

/** Minúsculas, sem acento, sem pontuação, espaços colapsados. Para letras latinas o tamanho de cada palavra não muda. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type Range = [number, number];
export type Hit = { item: SearchItem; ranges: { title: Range[]; subtitle: Range[] } };

export type SearchOptions = {
  items?: readonly SearchItem[];
  isOwner?: boolean;
  flags?: { billing?: boolean; duet?: boolean };
  limit?: number;
  /** Erros de digitação aceitos em palavras de 4+ letras (padrão 1). */
  typos?: number;
};

/** Palavras de ligação que não ajudam a achar nada ("taxa da maquininha"). */
const STOP = new Set(["de", "da", "do", "das", "dos", "a", "o", "e", "no", "na", "para", "pra", "um", "uma", "em"]);
/** Menos que isso ainda é só o começo da digitação: tratado como vazio. */
const MIN_QUERY = 3;
const TYPO_MIN_LEN = 4;

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}

/** Como a palavra da consulta bate na palavra-alvo: 3 igual, 2 começo, 1 erro de digitação, 0 não bate. */
function kind(q: string, w: string, typos: number, allowTypo: boolean): 0 | 1 | 2 | 3 {
  if (q === w) return 3;
  if (w.startsWith(q)) return 2;
  if (allowTypo && typos > 0 && q.length >= TYPO_MIN_LEN) {
    if (distance(q, w) <= typos || distance(q, w.slice(0, q.length)) <= typos) return 1;
  }
  return 0;
}

type Word = { norm: string; start: number; end: number };

/** Palavras do texto original com a posição nele (para destacar o trecho que bateu). */
function words(text: string): Word[] {
  const out: Word[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const norm = normalize(m[0]);
    if (norm) out.push({ norm, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function merge(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

const TITLE_SCORE = [0, 8, 20, 30] as const;
const KEYWORD_SCORE = [0, 6, 16, 24] as const;
const SUBTITLE_SCORE = [0, 0, 6, 10] as const;

function scoreItem(item: SearchItem, qWords: string[], typos: number): { hit: Hit; score: number } | null {
  const titleWords = words(item.title);
  const subtitleWords = words(item.subtitle);
  const keywordWords = item.keywords.flatMap((k) => normalize(k).split(" ").filter(Boolean));
  const ranges = { title: [] as Range[], subtitle: [] as Range[] };
  let total = 0;
  for (const q of qWords) {
    let best = 0;
    for (const w of titleWords) {
      const k = kind(q, w.norm, typos, true);
      if (!k) continue;
      best = Math.max(best, TITLE_SCORE[k]);
      ranges.title.push([w.start, k === 2 && w.norm.startsWith(q) ? w.start + q.length : w.end]);
    }
    for (const w of keywordWords) best = Math.max(best, KEYWORD_SCORE[kind(q, w, typos, true)]);
    for (const w of subtitleWords) {
      const k = kind(q, w.norm, typos, false);
      if (!k) continue;
      best = Math.max(best, SUBTITLE_SCORE[k]);
      ranges.subtitle.push([w.start, k === 2 ? w.start + q.length : w.end]);
    }
    if (best === 0) return null; // todas as palavras precisam bater
    total += best;
  }
  return { hit: { item, ranges: { title: merge(ranges.title), subtitle: merge(ranges.subtitle) } }, score: total };
}

/** Busca local no catálogo: sem rede, sem IA. Consulta curta demais ou só de pontuação devolve vazio. */
export function searchCatalog(query: string, opts: SearchOptions = {}): Hit[] {
  const { items = CATALOG, isOwner = true, flags = {}, limit = 6, typos = 1 } = opts;
  const norm = normalize(query);
  if (norm.length < MIN_QUERY) return [];
  const qWords = norm.split(" ").filter((w) => !STOP.has(w));
  if (qWords.length === 0) return [];
  const scored: { hit: Hit; score: number; order: number }[] = [];
  items.forEach((item, order) => {
    if (item.ownerOnly && !isOwner) return;
    if (item.flag && !flags[item.flag]) return;
    const res = scoreItem(item, qWords, typos);
    if (res) scored.push({ ...res, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, limit).map((s) => s.hit);
}

/** "Talvez seja isto": o melhor resultado aceitando 1 erro a mais, para quando a busca normal não achou nada. */
export function nearMiss(query: string, opts: SearchOptions = {}): Hit | null {
  const typos = (opts.typos ?? 1) + 1;
  return searchCatalog(query, { ...opts, typos, limit: 1 })[0] ?? null;
}
