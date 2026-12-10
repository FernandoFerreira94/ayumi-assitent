import { z } from "zod";

/** Regras puras da ficha técnica (mapa de cílios e fórmula de cor): sem banco e sem React. */

export type FichaKind = "lash" | "color";

const COLOR_SEGMENTS = ["colorista", "cabeleireiro"];

/** Quais fichas o estúdio usa, conforme os segmentos marcados. Ordem fixa: lash, color. */
export function fichaKindsFor(segments: readonly string[]): FichaKind[] {
  const kinds: FichaKind[] = [];
  if (segments.includes("lash_designer")) kinds.push("lash");
  if (segments.some((s) => COLOR_SEGMENTS.includes(s))) kinds.push("color");
  return kinds;
}

export const LASH_MIN_MM = 6;
export const LASH_MAX_MM = 16;
export const NOTES_MAX = 500;

const TECHNIQUE_LABEL = {
  fio_a_fio: "Fio a fio",
  volume_brasileiro: "Volume brasileiro",
  russo: "Russo",
  hibrido: "Híbrido",
} as const;

const EFFECT_LABEL = {
  natural: "Natural",
  gatinho: "Gatinho",
  boneca: "Boneca",
  esquilo: "Esquilo",
} as const;

const lengthMm = z.number().int().min(LASH_MIN_MM).max(LASH_MAX_MM);
const eyeMap = z.array(lengthMm).length(5);

export const lashData = z.object({
  technique: z.enum(["fio_a_fio", "volume_brasileiro", "russo", "hibrido"]),
  curl: z.enum(["C", "CC", "D", "L"]),
  thickness: z.enum(["0.05", "0.07", "0.10"]),
  effect: z.enum(["natural", "gatinho", "boneca", "esquilo"]).optional(),
  right: eyeMap,
  /** null = mesmo mapa nos dois olhos */
  left: eyeMap.nullable(),
  notes: z.string().max(NOTES_MAX).optional(),
});
export type LashData = z.infer<typeof lashData>;

const product = z.object({
  brand: z.string().max(60).optional(),
  name: z.string().min(1).max(80),
  amount: z.number().positive(),
  unit: z.enum(["g", "ml"]),
});

export const colorData = z.object({
  base: z.string().min(1).max(10),
  target: z.string().min(1).max(10),
  whitePct: z.number().min(0).max(100).optional(),
  products: z.array(product).min(1).max(8),
  oxidantVol: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(40)]).optional(),
  ratio: z.string().max(20).optional(),
  pauseMin: z.number().min(1).max(120).optional(),
  notes: z.string().max(NOTES_MAX).optional(),
});
export type ColorData = z.infer<typeof colorData>;

/** Valida o jsonb vindo do banco; dado fora do formato vira null em vez de quebrar a tela. */
export function parseFicha(kind: FichaKind, raw: unknown): LashData | ColorData | null {
  const result = (kind === "lash" ? lashData : colorData).safeParse(raw);
  return result.success ? result.data : null;
}

/** Ponto de partida de um mapa sem histórico. */
export const NEW_LASH: LashData = {
  technique: "volume_brasileiro",
  curl: "D",
  thickness: "0.07",
  right: [8, 9, 10, 11, 12],
  left: null,
};

/** Soma ou tira 1 mm de uma parte do olho, dentro de 6 a 16. Não altera o original. */
export function nudgeLength(map: LashData, eye: "right" | "left", zone: 0 | 1 | 2 | 3 | 4, delta: 1 | -1): LashData {
  // Mexer no esquerdo sem mapa próprio começa de uma cópia do direito.
  const current = eye === "right" ? map.right : (map.left ?? map.right);
  const next = [...current];
  next[zone] = Math.min(LASH_MAX_MM, Math.max(LASH_MIN_MM, next[zone] + delta));
  return eye === "right" ? { ...map, right: next } : { ...map, left: next };
}

export function fichaSummary(kind: FichaKind, data: LashData | ColorData): string {
  if (kind === "lash") {
    const lash = data as LashData;
    const parts: string[] = [TECHNIQUE_LABEL[lash.technique]];
    if (lash.effect) parts.push(EFFECT_LABEL[lash.effect]);
    parts.push(`${lash.curl} ${lash.thickness.replace(".", ",")}`);
    return parts.join(", ");
  }
  const color = data as ColorData;
  const base = `${color.base} → ${color.target}`;
  return color.pauseMin ? `${base} · ${color.pauseMin} min` : base;
}

/** Menor e maior comprimento do mapa, ex.: "8 a 12". Considera os dois olhos. */
export function lengthRange(data: LashData): string {
  const all = [...data.right, ...(data.left ?? [])];
  return `${Math.min(...all)} a ${Math.max(...all)}`;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

/** Compara dois JSON sem depender da ordem das chaves (jsonb não a preserva). */
export function sameData(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
