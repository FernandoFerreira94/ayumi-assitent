/**
 * Gera src/features/holidays/municipais.json a partir da lista aberta joaopbini/feriados-brasil (licença MIT,
 * cópia do aviso em src/features/holidays/LICENCA-feriados-brasil.txt).
 *
 *   git clone --depth 1 https://github.com/joaopbini/feriados-brasil
 *   node scripts/feriados-municipais.mjs feriados-brasil
 *
 * Rodar todo dezembro, com os anos de YEARS atualizados, e conferir o diff.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const YEARS = [2024, 2025, 2026];
const src = process.argv[2];
if (!src) throw new Error("uso: node scripts/feriados-municipais.mjs <pasta do clone>");

const read = (p) => JSON.parse(readFileSync(join(src, "dados", p), "utf8").replace(/^\uFEFF/, ""));
const cityKey = (city, uf) => `${city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()}/${uf}`;

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
}

/** Nacionais já saem do cálculo; a lista municipal repete vários. */
const NATIONAL = new Set(["1-1", "4-21", "5-1", "9-7", "10-12", "11-2", "11-15", "11-20", "12-25"]);
/** Distâncias da Páscoa que as cidades usam: Carnaval (seg, ter), Cinzas, Pascoela, Corpus Christi. */
const MOVABLE = new Set([-48, -47, -46, 8, 60]);

const ufs = new Map(read("localizacao/estados/estados.json").map((s) => [s.codigo_uf, s.uf]));
const cities = new Map(
  read("localizacao/municipios/municipios.json").map((m) => [m.codigo_ibge, cityKey(m.nome, ufs.get(m.codigo_uf))]),
);

/** ano → código IBGE → [{ m, d, name, off }] */
const byYear = new Map(
  YEARS.map((y) => {
    const map = new Map();
    for (const h of read(`feriados/municipal/json/${y}.json`)) {
      const [d, m] = h.data.split("/").map(Number);
      const off = Math.round((Date.UTC(y, m - 1, d) - easter(y)) / 86_400_000);
      const list = map.get(h.codigo_ibge) ?? [];
      list.push({ m, d, name: h.nome.trim(), off });
      map.set(h.codigo_ibge, list);
    }
    return [y, map];
  }),
);

const latest = YEARS.at(-1);
const out = {};
for (const [code, list] of byYear.get(latest)) {
  const key = cities.get(code);
  if (!key) continue;
  const rows = [];
  const seen = new Set();
  for (const { m, d, name, off } of list) {
    if (NATIONAL.has(`${m}-${d}`) || off === -2) continue;
    const movedBefore = YEARS.slice(0, -1).some((y) => byYear.get(y).get(code)?.some((h) => h.off === off));
    const movable = MOVABLE.has(off) && (movedBefore || /corpus christi/i.test(name));
    const label = /^feriado municipal$/i.test(name) ? [] : [name];
    const row = movable ? ["e", off, ...label] : [m, d, ...label];
    const id = row.slice(0, 2).join(":");
    if (!seen.has(id)) rows.push(row);
    seen.add(id);
  }
  if (rows.length) out[key] = rows;
}

const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(
  new URL("../src/features/holidays/municipais.json", import.meta.url),
  `${JSON.stringify(sorted)}\n`,
);
console.log(`${Object.keys(sorted).length} cidades`);
