/*
 * Renderiza a arte dos ícones (AppIconArt) com o tema do mascote embutido, para os scripts de ícone.
 * Cada chamada usa um identifierPrefix próprio: os ids dos filtros SVG não colidem entre ícones.
 */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { AppIconArt, type AppIconKind } from "../../src/components/brand/AppIconArt";

const THEMES = readFileSync("src/components/brand/mascot-themes.css", "utf8");
let renders = 0;

export type IconSpec = { kind: AppIconKind; size: number; safe?: boolean; background?: string | null };

/** Página HTML de `size` x `size` px com o ícone; pronta para `page.setContent` e print. */
export function iconPage({ kind, size, safe, background }: IconSpec): string {
  const svg = renderToStaticMarkup(<AppIconArt kind={kind} size={size} safe={safe} background={background} />, {
    identifierPrefix: `ic${renders++}`,
  });
  return `<style>${THEMES}html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:${
    background === null ? "transparent" : "#fff"
  }}svg{display:block}</style><div data-mascot="${kind}">${svg}</div>`;
}
