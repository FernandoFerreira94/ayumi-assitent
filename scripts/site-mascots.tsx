/*
 * Reescreve os mascotes embutidos (SVG) das páginas do site a partir do `Mascot` do código, para o site seguir o app.
 * Só mexe no que está entre os marcadores `<!--mascot:ID-->` e `<!--/mascot:ID-->`.
 * Também grava site/src/mascotes.json (SVG de cada mascote) e site/src/temas.json (cores lidas de mascot-themes.css),
 * que o gerador de páginas e o motor 3D usam.
 *   pnpm site:mascots
 */
import { readFileSync, writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { Mascot, type MascotMood } from "../src/components/brand/Mascot";
import type { MascotKind } from "../src/components/brand/mascots";

type Slot = { id: string; kind: MascotKind; mood: MascotMood };

/** `id` é também o prefixo dos ids internos do SVG (filtros e degradês) e precisa ser único na página. */
const PAGES: Record<string, Slot[]> = {
  "site/public/barbearia.html": [
    { id: "barba", kind: "barba", mood: "neutral" },
    { id: "topete", kind: "topete", mood: "neutral" },
    { id: "bone", kind: "bone", mood: "neutral" },
    { id: "gorila", kind: "gorila", mood: "neutral" },
    { id: "topete2", kind: "topete", mood: "neutral" },
    { id: "bone2", kind: "bone", mood: "neutral" },
  ],
};

/** O tamanho vem do CSS da página: sai width/height; o viewBox (e o enquadramento do corpo) fica. */
function svgOf({ id, kind, mood }: Slot) {
  return renderToStaticMarkup(<Mascot kind={kind} mood={mood} size={340} season={null} />, {
    identifierPrefix: `${id}-`,
  })
    .replace(/ width="[^"]*" height="[^"]*"/, "")
    .replace(/ class="[^"]*"/, "");
}

for (const [file, slots] of Object.entries(PAGES)) {
  let html = readFileSync(file, "utf8");
  for (const slot of slots) {
    const re = new RegExp(`(<!--mascot:${slot.id}-->)[\\s\\S]*?(<!--/mascot:${slot.id}-->)`);
    if (!re.test(html)) throw new Error(`${file}: marcador mascot:${slot.id} não encontrado`);
    html = html.replace(re, (_m, a: string, b: string) => `${a}${svgOf(slot)}${b}`);
  }
  writeFileSync(file, html);
  console.log(`${file} (${slots.length} mascotes)`);
}

/* ---------- mascotes e cores para o gerador de páginas e para o motor 3D ---------- */

const NOVE = ["bolha", "franja", "cachos", "gatinho", "rabo", "topete", "polvo", "lenco", "barba"] as const;

/** Mesmo SVG que o app desenha; o prefixo `_R_0_` dos ids é trocado pelo gerador a cada uso na página. */
const mascotes = Object.fromEntries(
  NOVE.map((k) => [k, renderToStaticMarkup(<Mascot kind={k} mood="neutral" size={340} season={null} />)
    .replace(/ width="[^"]*" height="[^"]*"/, "")
    .replace(/ class="[^"]*"/, "")]),
);

const css = readFileSync("src/components/brand/mascot-themes.css", "utf8");
/** Na Bolha, o bloco não traz estas três: valem as da marca. */
const MARCA = { primary: "#6d4aff", soft: "#eee9ff", accent: "#ff8fb1" };

function tema(k: string) {
  const bloco = css.match(new RegExp(`\\[data-mascot="${k}"\\]\\s*\\{([^}]*)\\}`))?.[1];
  if (!bloco) throw new Error(`mascot-themes.css: bloco de ${k} não encontrado`);
  const cor = (n: string, padrao?: string) => {
    const v = bloco.match(new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? padrao;
    if (!v) throw new Error(`mascot-themes.css: ${k} sem --${n}`);
    return v;
  };
  return {
    r: [0, 1, 2, 3, 4].map((i) => cor(`m-rim-${i}`)),
    b: [0, 1].map((i) => cor(`m-body-${i}`)),
    eye: cor("m-eye"),
    ck: cor("m-cheek"),
    x: cor("m-x"),
    p: cor("primary", MARCA.primary),
    s: cor("soft", MARCA.soft),
    a: cor("accent", MARCA.accent),
  };
}

writeFileSync("site/src/mascotes.json", JSON.stringify(mascotes, null, 1) + "\n");
writeFileSync("site/src/temas.json", JSON.stringify(Object.fromEntries(NOVE.map((k) => [k, tema(k)])), null, 1) + "\n");
console.log("site/src/mascotes.json e site/src/temas.json");
