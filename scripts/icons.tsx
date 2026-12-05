/*
 * Gera os ícones do app (aba do navegador, tela de início do iPhone e do Android, site) a partir do mascote do código,
 * no enquadramento "Espiando" com fundo branco (`AppIconArt`): Bolha nos arquivos padrão, Topete nos `*-topete*`.
 *   pnpm icons
 */
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { renderToStaticMarkup } from "react-dom/server";
import { Mascot } from "../src/components/brand/Mascot";
import { STARTUP_IMAGES } from "../src/lib/startup-images";
import { iconPage, type IconSpec } from "./lib/icon-render";

const ICONS: Array<{ out: string } & IconSpec> = [
  // iPhone arredonda sozinho e exige fundo opaco
  { out: "src/app/apple-icon.png", kind: "bolha", size: 180 },
  { out: "public/icons/icon-192.png", kind: "bolha", size: 192 },
  { out: "public/icons/icon-512.png", kind: "bolha", size: 512 },
  // Maskable: o Android recorta em círculo, então o enquadramento encolhe para os olhos ficarem na zona segura
  { out: "public/icons/icon-maskable-512.png", kind: "bolha", size: 512, safe: true },
  // Barbearia: Topete
  { out: "public/icons/apple-icon-topete.png", kind: "topete", size: 180 },
  { out: "public/icons/icon-topete-192.png", kind: "topete", size: 192 },
  { out: "public/icons/icon-topete-512.png", kind: "topete", size: 512 },
  { out: "public/icons/icon-topete-maskable-512.png", kind: "topete", size: 512, safe: true },
  // Site de venda
  { out: "site/public/apple-touch-icon.png", kind: "bolha", size: 180 },
  { out: "site/public/icon-192.png", kind: "bolha", size: 192 },
];

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage();
  for (const { out, ...spec } of ICONS) {
    await page.setViewportSize({ width: spec.size, height: spec.size });
    await page.setContent(iconPage(spec));
    await writeFile(out, await page.screenshot());
    console.log(`${out} (${spec.size}px)`);
  }
  // Aba do navegador: só a Bolha, sem fundo, para ler bem em 16 px
  const tab = renderToStaticMarkup(<Mascot size={340} season={null} />, { identifierPrefix: "tab" });
  await page.setViewportSize({ width: 64, height: 64 });
  await page.setContent(
    `<style>html,body{margin:0;width:64px;height:64px;background:transparent;display:grid;place-items:center}svg{width:64px;height:auto}</style>${tab}`,
  );
  await writeFile("src/app/icon.png", await page.screenshot({ omitBackground: true }));
  console.log("src/app/icon.png (64px)");
  // Abertura do PWA no iPhone: lavanda lisa, o primeiro quadro do splash
  await mkdir("public/splash", { recursive: true });
  for (const { url, width, height } of STARTUP_IMAGES) {
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>html,body{margin:0;background:#6D4AFF}</style>`);
    await writeFile(`public${url}`, await page.screenshot());
    console.log(`public${url}`);
  }
  await browser.close();
}

main().catch((err) => {
  console.error("Falha ao gerar os ícones:", err);
  process.exit(1);
});
