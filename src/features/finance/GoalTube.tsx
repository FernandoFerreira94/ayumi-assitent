"use client";

import { Tubo } from "@/components/ui/Tubo";

/** Barra da meta: fina para todos; com a chave, um tubo com líquido que avança. Meta batida fica verde. */
export function GoalTube({ pct, reached }: { pct: number; reached: boolean }) {
  return (
    <Tubo
      label="Meta do mês"
      now={pct}
      max={100}
      pct={pct}
      color={reached ? "var(--ok)" : "var(--primary)"}
      roxo={!reached}
      className="h-1.5 overflow-hidden rounded-full bg-soft"
    />
  );
}
