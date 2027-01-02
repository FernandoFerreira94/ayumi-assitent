import { createTranslator } from "use-intl/core";
import type { Traduz } from "@/i18n/entrada-pt";
import tour from "../../../messages/pt-BR/tour.json";

/**
 * Passos do tour, que abre depois da entrada de primeiro acesso. Bem curto (ninguém presta atenção em tour longo):
 * 2 balões na tela onde a pessoa está, o + com as abas e onde fica Ajustes (inclusive conectar o WhatsApp). `target`
 * é um seletor (pode casar vários elementos: o destaque cobre todos; o que não está na tela é ignorado); `path` leva
 * à tela do passo. "tap" só avança quando a pessoa toca no destaque; "next" tem botão.
 */
export type TourStep = {
  target?: string;
  /** Tela onde o passo acontece; sem `path`, fica onde está. */
  path?: "/ajustes";
  chave: string;
  title: string;
  text: string;
  advance: "next" | "tap";
};

const ptTour = createTranslator({ locale: "pt-BR", messages: { tour }, namespace: "tour" }) as unknown as Traduz;

/** Balão pela chave em `messages/<idioma>/tour.json`; `title`/`text` ficam em português, a tela troca pelo idioma. */
export function balao(chave: string, target: string, advance: TourStep["advance"] = "next"): TourStep {
  return { chave, target, advance, title: ptTour(`${chave}.titulo`), text: ptTour(`${chave}.texto`) };
}

export const TOUR_STEPS: TourStep[] = [
  balao("inicio", '.tabbar, .duet-nav, [data-tour="sidenav"]'),
  // O botão do menu muda de nome com o idioma
  balao("resto", 'button[aria-label^="Abrir menu"], button[aria-label^="Open menu"], button[aria-label^="Abrir menú"], [data-tour="sidenav"] a[href="/ajustes"]'),
];

export type Box = { top: number; left: number; width: number; height: number };

/** Caixa que cobre todos os retângulos visíveis, com folga; null quando nenhum está na tela. */
export function unionBox(rects: Box[], pad = 8): Box | null {
  const seen = rects.filter((r) => r.width > 0 && r.height > 0);
  if (seen.length === 0) return null;
  const top = Math.min(...seen.map((r) => r.top)) - pad;
  const left = Math.min(...seen.map((r) => r.left)) - pad;
  const bottom = Math.max(...seen.map((r) => r.top + r.height)) + pad;
  const right = Math.max(...seen.map((r) => r.left + r.width)) + pad;
  return { top, left, width: right - left, height: bottom - top };
}
