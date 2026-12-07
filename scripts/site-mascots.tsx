/*
 * Reescreve os mascotes embutidos (SVG) das páginas do site a partir do `Mascot` do código, para o site seguir o app.
 * Só mexe no que está entre os marcadores `<!--mascot:ID-->` e `<!--/mascot:ID-->`.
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
