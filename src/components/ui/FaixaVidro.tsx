"use client";

import { useLayoutEffect, useRef } from "react";
import { GlassFill } from "./GlassFill";

/**
 * Faixa do alto em vidro: flutua presa no topo e a tela passa por trás. Publica a própria altura em
 * `--faixa-net`, `--faixa-app` ou `--faixa-uso`, para o que também fica preso (outra faixa, ganhos do dia) parar abaixo dela.
 */
export function FaixaVidro({
  vaga,
  icon,
  children,
  action,
  urgente = false,
}: {
  vaga: "net" | "app" | "uso";
  icon: React.ReactNode;
  children: React.ReactNode;
  action?: React.ReactNode;
  /** Algo parou: o leitor de tela fala na hora */
  urgente?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    const name = `--faixa-${vaga}`;
    const publish = () => root.setProperty(name, `${el.offsetHeight}px`);
    publish();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.removeProperty(name);
    };
  }, [vaga]);
  return (
    <div ref={ref} role={urgente ? "alert" : "status"} className="faixa-lugar" data-vaga={vaga}>
      <div data-glass-host="" className="faixa-vidro glass">
        <GlassFill kind="clear" parado />
        {icon}
        <span className="min-w-0 flex-1">{children}</span>
        {action}
      </div>
    </div>
  );
}
