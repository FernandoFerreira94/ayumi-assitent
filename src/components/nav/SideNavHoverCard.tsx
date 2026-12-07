"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP_PX = 12;
const SHOW_DELAY_MS = 220;

type Tip = { title: string; hint: string; top: number; left: number };

/**
 * Cartão de informação do menu lateral: ao passar o mouse (ou focar com o teclado) num item com `data-tip-title`,
 * mostra um cartão de vidro ao lado do menu com o nome e uma linha sobre a tela. É um só cartão para o menu inteiro,
 * guiado por eventos delegados no <nav>: fica fora do `.sidenav-scroll` (que corta o que passa da borda) e não pesa
 * por item. Só decora: o nome acessível continua no próprio item, por isso o cartão é aria-hidden.
 * Em tela de toque (sem hover) nunca aparece.
 */
export function SideNavHoverCard({ navRef }: { navRef: React.RefObject<HTMLElement | null> }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const hide = () => {
      clearTimeout(timer.current);
      setTip(null);
    };
    const show = (e: Event) => {
      const el = (e.target as Element).closest<HTMLElement>("[data-tip-title]");
      if (!el || !nav.contains(el)) return hide();
      if (e.type === "pointerover" && (e as PointerEvent).pointerType !== "mouse") return;
      const { tipTitle, tipHint } = el.dataset;
      clearTimeout(timer.current);
      timer.current = setTimeout(
        () => {
          const r = el.getBoundingClientRect();
          setTip({
            title: tipTitle ?? "",
            hint: tipHint ?? "",
            top: r.top + r.height / 2,
            left: nav.getBoundingClientRect().right + GAP_PX,
          });
        },
        // Já com um cartão aberto, trocar de item é imediato: só a 1ª aparição espera
        e.type === "focusin" ? 0 : SHOW_DELAY_MS,
      );
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    nav.addEventListener("pointerover", show);
    nav.addEventListener("focusin", show);
    nav.addEventListener("pointerleave", hide);
    nav.addEventListener("focusout", hide);
    nav.addEventListener("click", hide);
    nav.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer.current);
      nav.removeEventListener("pointerover", show);
      nav.removeEventListener("focusin", show);
      nav.removeEventListener("pointerleave", hide);
      nav.removeEventListener("focusout", hide);
      nav.removeEventListener("click", hide);
      nav.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [navRef]);

  if (!tip) return null;
  // Portal no <body>: o <nav> corta o que passa da borda (overflow) e o backdrop-filter dele prenderia o `fixed` a ele.
  return createPortal(
    <div aria-hidden="true" className="sidenav-tip" style={{ top: tip.top, left: tip.left }}>
      <b>{tip.title}</b>
      {tip.hint ? <span>{tip.hint}</span> : null}
    </div>,
    document.body,
  );
}
