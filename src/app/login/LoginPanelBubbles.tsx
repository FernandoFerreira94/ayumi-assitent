"use client";

import { useEffect, useRef } from "react";

type Bubble = { x: number; y: number; r: number; v: number; p: number };

/**
 * Bolhas furta-cor subindo no fundo do painel do login (desktop), as mesmas do topo do site
 * (site/public/js/bolha.js, bubbleField): sobem, balançam, fogem do cursor e renascem embaixo.
 * Só roda com o painel visível (>= 1024px), para na aba escondida e fica parada com movimento reduzido.
 */
/** Cores do degradê de cada bolha: Bolha (lavanda e rosa) ou Topete (céu e azul). */
const TONES = {
  bolha: ["rgba(255,255,255,.7)", "rgba(255,143,177,.7)", "rgba(241,237,255,.7)"],
  topete: ["rgba(255,255,255,.75)", "rgba(56,189,248,.75)", "rgba(219,234,254,.7)"],
} as const;

export function LoginPanelBubbles({ tone = "bolha" }: { tone?: keyof typeof TONES }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const cx = cv?.getContext("2d");
    if (!cv || !cx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const desktop = matchMedia("(min-width: 1024px)");
    let W = 0;
    let H = 0;
    let B: Bubble[] = [];
    let raf = 0;
    const m = { x: -999, y: -999 };

    const nb = (any: boolean): Bubble => ({
      x: Math.random() * W,
      y: any ? Math.random() * H : H + 40,
      r: 4 + Math.random() * 22,
      v: 0.2 + Math.random() * 0.5,
      p: Math.random() * 6.3,
    });

    function size() {
      const d = Math.min(devicePixelRatio || 1, 2);
      W = cv!.clientWidth;
      H = cv!.clientHeight;
      cv!.width = W * d;
      cv!.height = H * d;
      cx!.setTransform(d, 0, 0, d, 0, 0);
      B = Array.from({ length: Math.round(W / 34) }, () => nb(true));
    }

    function draw(t: number) {
      cx!.clearRect(0, 0, W, H);
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (!reduce) {
          b.y -= b.v;
          b.x += Math.sin(t * 0.001 + b.p) * 0.3;
        }
        const dx = b.x - m.x;
        const dy = b.y - m.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 130 && dist > 0) {
          b.x += (dx / dist) * 2;
          b.y += (dy / dist) * 2;
        }
        if (b.y < -50) B[i] = nb(false);
        // Mesmo degradê do site, clareado para o fundo lavanda
        const g = cx!.createLinearGradient(b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r);
        g.addColorStop(0, TONES[tone][0]);
        g.addColorStop(0.5, TONES[tone][1]);
        g.addColorStop(1, TONES[tone][2]);
        cx!.strokeStyle = g;
        cx!.lineWidth = 1.6;
        cx!.beginPath();
        cx!.arc(b.x, b.y, b.r, 0, 6.283);
        cx!.stroke();
        cx!.fillStyle = "rgba(255,255,255,.8)";
        cx!.beginPath();
        cx!.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, Math.max(1, b.r * 0.18), 0, 6.283);
        cx!.fill();
      }
    }

    function loop(t: number) {
      draw(t);
      raf = requestAnimationFrame(loop);
    }

    function start() {
      cancelAnimationFrame(raf);
      raf = 0;
      if (!desktop.matches) return;
      size();
      if (reduce || document.hidden) draw(0);
      else raf = requestAnimationFrame(loop);
    }

    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      m.x = e.clientX - r.left;
      m.y = e.clientY - r.top;
    };

    start();
    desktop.addEventListener("change", start);
    addEventListener("resize", start);
    document.addEventListener("visibilitychange", start);
    if (!reduce) addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      desktop.removeEventListener("change", start);
      removeEventListener("resize", start);
      document.removeEventListener("visibilitychange", start);
      removeEventListener("pointermove", onMove);
    };
  }, [tone]);

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />;
}
