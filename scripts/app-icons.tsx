/*
 * Gera as imagens-fonte dos apps da loja (Capacitor) em mobile/assets, com a mesma arte de `pnpm icons` (AppIconArt).
 * Depois rode `npm run assets` dentro de mobile/ para gerar todos os tamanhos do Android e do iPhone.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { renderToStaticMarkup } from "react-dom/server";
import { Mascot } from "../src/components/brand/Mascot";
import { iconPage, type IconSpec } from "./lib/icon-render";

// Mesmo roxo do primeiro quadro do splash do PWA: a casca nativa emenda direto no splash do app web
const SPLASH_BG = "#6D4AFF";

/** Ícones: Bolha Espiando com fundo branco. A frente do adaptativo vai sem fundo e na zona segura (o sistema recorta). */
const ICONS: Array<{ out: string } & IconSpec> = [
  // iPhone e ícone legado do Android: fundo opaco (a App Store recusa ícone com transparência)
  { out: "mobile/assets/icon-only.png", kind: "bolha", size: 1024 },
  { out: "mobile/assets/icon-foreground.png", kind: "bolha", size: 1024, safe: true, background: null },
];

/** Bolha do widget: a mesma do app, em PNG (iPhone) e WebP (Android). 480 x 428, com folga para a sombra. */
const WIDGET = [
  { mood: "neutral", ios: "bolha", android: "widget_bolha" },
  { mood: "happy", ios: "bolha-feliz", android: "widget_bolha_feliz" },
] as const;

async function main() {
  await mkdir("mobile/assets", { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage();
  for (const { out, ...spec } of ICONS) {
    await page.setViewportSize({ width: spec.size, height: spec.size });
    await page.setContent(iconPage(spec));
    await writeFile(out, await page.screenshot({ omitBackground: spec.background === null }));
    console.log(`${out} (${spec.size}px)`);
  }
  // Fundo do adaptativo: branco liso
  await page.setViewportSize({ width: 1024, height: 1024 });
  await page.setContent(`<style>html,body{margin:0;background:#fff}</style>`);
  await writeFile("mobile/assets/icon-background.png", await page.screenshot());
  console.log("mobile/assets/icon-background.png (1024px)");
  // Splash (mínimo 2732 px): roxo liso, sem mascote. Quem mostra o mascote (o escolhido pela pessoa) é a animação
  // de components/brand/Splash.tsx, que começa neste mesmo roxo. O tema do app é sempre claro, o escuro repete
  await page.setViewportSize({ width: 2732, height: 2732 });
  await page.setContent(`<style>html,body{margin:0;background:${SPLASH_BG}}</style>`);
  const splash = await page.screenshot();
  for (const out of ["mobile/assets/splash.png", "mobile/assets/splash-dark.png"]) {
    await writeFile(out, splash);
    console.log(`${out} (2732px)`);
  }
  await page.setViewportSize({ width: 480, height: 428 });
  for (const { mood, ios, android } of WIDGET) {
    const svg = renderToStaticMarkup(<Mascot kind="bolha" mood={mood} size={440} season={null} />, { identifierPrefix: ios });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block;margin:6px 20px}</style>${svg}`,
    );
    const png = await page.screenshot({ omitBackground: true });
    const webp = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      canvas.getContext("2d")!.drawImage(img, 0, 0);
      return canvas.toDataURL("image/webp", 0.92).split(",")[1]!;
    }, png.toString("base64"));
    await writeFile(`mobile/ios/App/BubblyWidget/Assets.xcassets/${ios}.imageset/${ios}.png`, png);
    await writeFile(`mobile/android/app/src/main/res/drawable-nodpi/${android}.webp`, Buffer.from(webp, "base64"));
    console.log(`${ios} (widget)`);
  }
  await browser.close();
}

main().catch((err) => {
  console.error("Falha ao gerar as imagens dos apps:", err);
  process.exit(1);
});
