"use client";

import { useEffect, useRef } from "react";

type Bubble = { x: number; y: number; r: number; v: number; p: number; k: number };

/**
 * Bolhas furta-cor subindo no fundo do painel do login (desktop), as mesmas do topo do site
 * (site/public/js/bolha.js, bubbleField): sobem, balançam, fogem do cursor e renascem embaixo.
 * Só roda com o painel visível (>= 1024px), para na aba escondida e fica parada com movimento reduzido.
 */
/** Cores do degradê de cada bolha (lavanda e rosa). */
const BUBBLE = ["rgba(255,255,255,.7)", "rgba(255,143,177,.7)", "rgba(241,237,255,.7)"] as const;

/** Topete (barbearia): no lugar das bolhas sobem tesoura, pente, navalha e bigode em traço dourado. */
const TOOLS = [scissors, comb, razor, mustache];

function scissors(c: CanvasRenderingContext2D) {
  c.beginPath();
  c.arc(-0.45, 0.55, 0.28, 0, 6.283);
  c.moveTo(0.73, 0.55);
  c.arc(0.45, 0.55, 0.28, 0, 6.283);
  c.moveTo(-0.3, 0.3);
  c.lineTo(0.45, -0.9);
  c.moveTo(0.3, 0.3);
  c.lineTo(-0.45, -0.9);
  c.stroke();
}

function comb(c: CanvasRenderingContext2D) {
  c.beginPath();
  c.roundRect(-0.9, -0.5, 1.8, 0.35, 0.1);
  for (let x = -0.75; x <= 0.76; x += 0.25) {
    c.moveTo(x, -0.15);
    c.lineTo(x, 0.5);
  }
  c.stroke();
}

function razor(c: CanvasRenderingContext2D) {
  c.beginPath();
  c.moveTo(-0.9, 0.15);
  c.lineTo(0.1, 0.15);
  c.quadraticCurveTo(0.1, -0.45, -0.55, -0.45);
  c.lineTo(-0.9, -0.45);
  c.closePath();
  c.moveTo(0.1, 0.15);
  c.lineTo(0.9, 0.45);
  c.stroke();
}

function mustache(c: CanvasRenderingContext2D) {
  c.beginPath();
  c.moveTo(0, -0.1);
  c.bezierCurveTo(-0.3, -0.45, -0.7, -0.2, -0.95, -0.4);
  c.bezierCurveTo(-0.8, 0.25, -0.3, 0.2, 0, 0.05);
  c.bezierCurveTo(0.3, 0.2, 0.8, 0.25, 0.95, -0.4);
  c.bezierCurveTo(0.7, -0.2, 0.3, -0.45, 0, -0.1);
  c.stroke();
}

export function LoginPanelBubbles({ tone = "bolha" }: { tone?: "bolha" | "topete" }) {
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
      k: Math.floor(Math.random() * TOOLS.length),
    });

    function size() {
      const d = Math.min(devicePixelRatio || 1, 2);
      W = cv!.clientWidth;
      H = cv!.clientHeight;
      cv!.width = W * d;
      cv!.height = H * d;
      cx!.setTransform(d, 0, 0, d, 0, 0);
      B = Array.from({ length: Math.round(W / (tone === "topete" ? 60 : 34)) }, () => nb(true));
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
        if (tone === "topete") {
          // Traço fino dourado, girando devagar, com tamanho mínimo para a peça ser reconhecível
          const r = 10 + b.r * 0.8;
          cx!.save();
          cx!.translate(b.x, b.y);
          cx!.rotate(Math.sin(t * 0.0006 + b.p) * 0.5 + b.p);
          cx!.scale(r, r);
          cx!.lineWidth = 1.5 / r;
          cx!.lineCap = "round";
          cx!.lineJoin = "round";
          cx!.strokeStyle = `rgba(253,224,71,${0.35 + (b.r / 26) * 0.45})`;
          TOOLS[b.k](cx!);
          cx!.restore();
          continue;
        }
        // Mesmo degradê do site, clareado para o fundo lavanda
        const g = cx!.createLinearGradient(b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r);
        g.addColorStop(0, BUBBLE[0]);
        g.addColorStop(0.5, BUBBLE[1]);
        g.addColorStop(1, BUBBLE[2]);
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
