import { easter } from "@/features/owner-notices/holidays";

/**
 * Datas comemorativas da Bolha: nos 4 dias até cada uma (o dia e os 3 antes) ela ganha um acessório, sozinha.
 * Tudo pela data do estúdio (America/Sao_Paulo). Páscoa, Carnaval e Dia das Mães são calculados.
 */
export type Season =
  "anonovo" | "carnaval" | "mulher" | "pascoa" | "maes" | "namorados" | "junina" | "criancas" | "halloween" | "natal";

/** Saudação curta que abre o balão do painel nos dias da data. */
export const SEASON_GREETING: Record<Season, string> = {
  anonovo: "Feliz ano novo!",
  carnaval: "Bom carnaval!",
  mulher: "Feliz Dia da Mulher!",
  pascoa: "Feliz Páscoa!",
  maes: "Feliz Dia das Mães!",
  namorados: "Feliz Dia dos Namorados!",
  junina: "Arraiá chegou!",
  criancas: "Feliz Dia das Crianças!",
  halloween: "Feliz Halloween!",
  natal: "Boas festas!",
};

const DAY = 864e5;
const utc = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);

/** Quantos dias a Bolha fica com o acessório: o dia da data e os 3 antes (Natal 25/12 → desde 22/12). */
export const SEASON_DAYS = 4;
const span = (day: number, days = SEASON_DAYS): [number, number] => [day - (days - 1) * DAY, day];

/** Natal começa um dia antes das outras datas: o gorro entra em 21/12 (decisão do Fernando, 20/12/2026). */
const NATAL_DAYS = 5;

function windows(y: number): [Season, number, number][] {
  const e = Date.parse(`${easter(y)}T00:00:00Z`);
  const may1 = new Date(utc(y, 5, 1)).getUTCDay();
  const mothers = utc(y, 5, 1 + ((7 - may1) % 7) + 7); // 2º domingo de maio
  return [
    ["anonovo", ...span(utc(y, 1, 1))],
    ["anonovo", ...span(utc(y + 1, 1, 1))], // 29 a 31/12 já mostram o ano que vem
    ["carnaval", ...span(e - 47 * DAY)], // sábado até a terça de carnaval
    ["mulher", ...span(utc(y, 3, 8))],
    ["pascoa", ...span(e)],
    ["maes", ...span(mothers)],
    ["namorados", ...span(utc(y, 6, 12))],
    ["junina", ...span(utc(y, 6, 24))], // São João
    ["criancas", ...span(utc(y, 10, 12))],
    ["halloween", ...span(utc(y, 10, 31))],
    ["natal", ...span(utc(y, 12, 25), NATAL_DAYS)],
  ];
}

/** Data comemorativa do dia (YYYY-MM-DD). Se duas caem juntas, vale a que chega primeiro. */
export function seasonOn(date: string): Season | null {
  const [y, m, d] = date.split("-").map(Number);
  const t = utc(y, m, d);
  let best: Season | null = null;
  let gap = Infinity;
  for (const [s, a, b] of windows(y)) {
    if (t >= a && t <= b && b - t < gap) {
      best = s;
      gap = b - t;
    }
  }
  return best;
}
