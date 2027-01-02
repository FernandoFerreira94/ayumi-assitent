// src/components/ui/AdaptiveSheet.tsx
"use client";

import { Drawer } from "@/components/ui/Gaveta";
import { useGlass } from "@/features/glass/useGlass";
import { useIsWide } from "@/lib/use-media";
import { Vidro } from "./Vidro";
import { useTranslations } from "next-intl";

export type SheetSide = "bottom" | "right";

/** Painel do tablet/desktop: altura toda, 440 px, colado à direita. O z-index fica com quem chama (vai em `shared`). */
export const SIDE_PANEL =
  "fixed inset-y-0 right-0 flex h-dvh w-[min(440px,100vw)] flex-col overflow-y-auto rounded-l-3xl px-6 pb-6 pt-[max(env(safe-area-inset-top),24px)] outline-none";

/**
 * Miolo que rola dentro da folha (a folha fica com `flex flex-col` e sem overflow).
 * O vaul põe `touch-action: none` no [data-vaul-drawer]: se a própria folha rolar, o iPhone trava a rolagem.
 * Num filho, a rolagem é nativa (com inércia) e o vaul ainda fecha arrastando quando o miolo está no topo.
 * No painel lateral o padding já vem do SIDE_PANEL.
 */
export const SHEET_SCROLL =
  "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0";

/** Celular: folha que sobe de baixo (como sempre). Tablet e desktop: painel à direita, que deixa a tela visível. */
export function useSheetSide(): SheetSide {
  return useIsWide() ? "right" : "bottom";
}

/** `bottom` é a classe de posição e tamanho da folha no celular; `shared` vale nos dois lados (fundo, z-index, flex). */
export function sheetClass(side: SheetSide, bottom: string, shared = ""): string {
  return [shared, side === "right" ? SIDE_PANEL : bottom].filter(Boolean).join(" ");
}

const X = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
    className="size-5"
  >
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
const FOCO = "focus-visible:outline-2 focus-visible:outline-primary";

/** O X de vidro da prancha 14, para a folha que não fecha pelo `SidePanelClose`. Só em tela que já conferiu `useGlass()`. */
export function FecharVidro({ onClose, className }: { onClose: () => void; className: string }) {
  const t = useTranslations("ui");
  return (
    <button
      type="button"
      aria-label={t("fechar")}
      onClick={onClose}
      data-glass-host=""
      className={`vidro vidro-claro folha-x grid size-11 shrink-0 place-content-center rounded-full ${FOCO} ${className}`}
    >
      <Vidro />
      {X}
    </button>
  );
}

/** No painel lateral não há "puxar para baixo": botão Fechar visível. Esc também fecha (vaul). No Liquid Glass o X aparece
    também na folha do celular (prancha 14). */
export function SidePanelClose() {
  const t = useTranslations("ui");
  const glass = useGlass();
  return (
    <Drawer.Close
      aria-label={t("fechar")}
      data-glass-host={glass ? "" : undefined}
      className={`right-4 top-[max(env(safe-area-inset-top),16px)] size-11 place-content-center rounded-full ${FOCO} ${
        glass ? "vidro vidro-claro folha-x absolute! grid max-md:top-3" : "absolute hidden text-muted md:grid"
      }`}
    >
      {glass ? <Vidro /> : null}
      {X}
    </Drawer.Close>
  );
}
