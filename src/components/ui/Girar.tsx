"use client";

import { lazy } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Reserva } from "./Reserva";

const GlassKnob = lazy(async () => {
  const [, m] = await Promise.all([import("./vidro-motor"), import("@/components/liquid-glass/glass-knob")]);
  return { default: m.GlassKnob };
});

const TAMANHO = 84;

/**
 * Botão de girar para porcentagem (Liquid Knob, prancha 8), ao lado do campo de digitar, que continua valendo. Só com a
 * chave do vidro. `value` é o texto do campo ("40" ou "37,5"). Dentro da gaveta, girar não a puxa.
 */
export function Girar({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  if (!useGlass()) return null;
  const n = Number(value.replace(",", "."));
  return (
    <div data-vaul-no-drag="" className="shrink-0" style={{ width: TAMANHO + 36, height: TAMANHO + 36 }}>
      <Reserva fallback={null}>
        <GlassKnob
          aria-label={label}
          value={Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0}
          onValueChange={(v) => onChange(String(v))}
          format={(v) => `${String(v).replace(".", ",")}%`}
          size={TAMANHO}
        />
      </Reserva>
    </div>
  );
}
