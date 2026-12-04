/*
 * Prancha de conferência dos mascotes em 3D, gerada do componente real (renderToStaticMarkup).
 * Saída: HTML estático (CSS dos temas embutido) e, se o Chromium estiver disponível, um print em página inteira.
 *   pnpm mascot:board [pasta-de-saida]      (padrão: raiz do repo; PW_CHROMIUM_PATH aponta o Chromium)
 * "Antes x depois": o "antes" vem do Mascot.tsx de MASCOT_BEFORE_REF (padrão 4792be6), lido do git.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { renderToStaticMarkup } from "react-dom/server";
import { Mascot, type MascotMood, type MascotWeather } from "../src/components/brand/Mascot";
import { MASCOT_GROUPS, MASCOTS, type MascotKind } from "../src/components/brand/mascots";
import type { Season } from "../src/components/brand/season";

const MOODS: MascotMood[] = [
  "neutral", "happy", "shy", "peek", "thinking", "worried", "wink", "focused", "alert", "sad",
];
const SEASONS: Season[] = ["natal"];
const WEATHERS: MascotWeather[] = ["rain", "cold"];
const BEFORE_REF = process.env.MASCOT_BEFORE_REF || "4792be6";

type Props = React.ComponentProps<typeof Mascot>;
type MascotComponent = (p: Props) => React.ReactElement;

// Cada renderToStaticMarkup recomeça o useId do zero: sem prefixo próprio os ids dos filtros colidiriam na página
let renders = 0;

/** Um mascote dentro do seu tema de cor (`data-mascot`), com `season` sempre explícito: a prancha não depende do dia. */
const tile = (C: MascotComponent, kind: MascotKind, size: number, p: Partial<Props> = {}) =>
  `<div data-mascot="${kind}" class="m">${renderToStaticMarkup(<C kind={kind} size={size} season={null} {...p} />, { identifierPrefix: `b${renders++}` })}</div>`;

const card = (inner: string, label: string, cls = "") =>
  `<figure class="card ${cls}">${inner}<figcaption>${label}</figcaption></figure>`;

/** O "antes" é o Mascot.tsx de antes do 3D, lido do git para um arquivo temporário ao lado do atual. */
async function loadBefore(): Promise<MascotComponent | null> {
  const tmp = resolve("src/components/brand/MascotBefore.tmp.tsx");
  try {
    const src = execFileSync("git", ["show", `${BEFORE_REF}:src/components/brand/Mascot.tsx`], { encoding: "utf8" });
    writeFileSync(tmp, src);
    return ((await import(pathToFileURL(tmp).href)) as { Mascot: MascotComponent }).Mascot;
  } catch (err) {
    console.warn("Sem o bloco antes x depois:", (err as Error).message);
    return null;
  } finally {
    rmSync(tmp, { force: true });
  }
}

function build(Before: MascotComponent | null) {
  const css = ["mascot-themes.css", "season.css"].map((f) => readFileSync(`src/components/brand/${f}`, "utf8")).join("\n");
  const after = Mascot as MascotComponent;

  // A Bolha é o padrão e abre a grade; as categorias vêm depois
  const bolha = card(tile(after, "bolha", 120), "Bolha (padrão)");
  const groups = MASCOT_GROUPS.map(
    (g) =>
      `<h3>${g.name}</h3><div class="grid">${MASCOTS.filter((m) => m.group === g.id)
        .map((m) => card(tile(after, m.id, 120), m.name))
        .join("")}</div>`,
  ).join("");

  const moods = (kind: MascotKind) =>
    `<div class="grid moods">${MOODS.map((m) => card(tile(after, kind, 120, { mood: m }), m)).join("")}</div>`;

  const extras = (kind: MascotKind) =>
    `<div class="grid">${[
      ...SEASONS.map((s) => card(tile(after, kind, 120, { season: s }), `Natal`)),
      ...WEATHERS.map((w) => card(tile(after, kind, 120, { weather: w }), w === "rain" ? "chuva" : "frio")),
    ].join("")}</div>`;

  const sizes = (kind: MascotKind) =>
    `<div class="row">${[30, 60, 240]
      .map((s) => card(tile(after, kind, s), `${s} px${s < 40 ? " (sem filtro)" : ""}`, "tight"))
      .join("")}</div>`;

  const compare = Before
    ? `<h2>Antes x depois</h2><p class="sub">Esquerda: o desenho de antes do 3D (${BEFORE_REF}). Direita: o de agora. O \"antes\" só desfaz o Mascot.tsx; o fio dourado do Topete vem dos corpos e já aparece nos dois.</p>
       <div class="grid cmp">${(["bolha", "topete", "dino", "mia"] as MascotKind[])
         .map(
           (k) =>
             card(tile(Before, k, 140), "antes", "tight") + card(tile(after, k, 140), `depois · ${k}`, "tight"),
         )
         .join("")}</div>`
    : "";

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prancha · mascotes em 3D</title>
<link href="https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&display=swap" rel="stylesheet">
<style>
${css}
:root{--tinta:#17142B;--cinza:#6B6585}
*{box-sizing:border-box}
body{margin:0;padding:40px 32px 72px;font-family:Quicksand,system-ui,sans-serif;background:#F6F4FF;color:var(--tinta);max-width:1180px;margin-inline:auto}
h1{font-size:30px;margin:0}
h2{font-size:22px;margin:44px 0 6px}
h3{font-size:15px;margin:22px 0 10px;color:var(--cinza);text-transform:uppercase;letter-spacing:.06em}
.sub{color:var(--cinza);font-weight:500;margin:6px 0 0;max-width:720px;line-height:1.45}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.row{display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap}
.card{margin:0;background:#fff;border-radius:18px;padding:14px 8px 10px;display:flex;flex-direction:column;align-items:center;gap:6px;box-shadow:0 1px 0 #E6E0FA}
.card.tight{padding:14px 18px 10px}
.card figcaption{font-size:13px;font-weight:600;color:var(--cinza)}
.m{display:grid;place-items:center}
.grid>.card>.m{min-height:128px}
.m svg{display:block}
.cmp{grid-template-columns:repeat(4,1fr)}
@media(max-width:760px){.cmp{grid-template-columns:repeat(2,1fr)}}
</style></head><body>
<h1>Mascotes em 3D</h1>
<p class="sub">Gerada do componente real (<code>Mascot.tsx</code>). Mesmas formas, rostos e temas; volume por sombra interna, brilho, sombra embaixo e olhos de vidro. Abaixo de 40 px o desenho fica sem filtro.</p>
<h2>Os 24 mascotes · 120 px</h2>
<div class="grid">${bolha}</div>
${groups}
<h2>Humores · Bolha</h2>${moods("bolha")}
<h2>Humores · Topete (fio dourado)</h2>${moods("topete")}
<h2>Natal, chuva e frio</h2>
<h3>Bolha</h3>${extras("bolha")}<h3>Topete</h3>${extras("topete")}
<h2>Tamanhos</h2>
<h3>Bolha</h3>${sizes("bolha")}<h3>Topete</h3>${sizes("topete")}
${compare}
</body></html>`;
}

async function main() {
  const out = resolve(process.argv[2] ?? ".");
  mkdirSync(out, { recursive: true });
  const html = build(await loadBefore());
  const file = join(out, "prancha-mascote-3d.html");
  writeFileSync(file, html);
  console.log(file);
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1240, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(file).href, { waitUntil: "networkidle" }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  const png = join(out, "prancha-mascote-3d.png");
  await page.screenshot({ path: png, fullPage: true });
  console.log(png);
  await browser.close();
}

main().catch((err) => {
  console.error("Falha ao gerar a prancha:", err);
  process.exit(1);
});
