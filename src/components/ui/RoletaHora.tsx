"use client";

import { lazy, useImperativeHandle, useRef, type Ref } from "react";
import { Reserva } from "@/components/ui/Reserva";

const GlassDateReel = lazy(() =>
  import("@/components/liquid-glass/glass-date-reel").then((m) => ({ default: m.GlassDateReel })),
);

export type RoletaRef = {
  /** O horário quando a roleta parar de girar (na hora, se já estiver parada). */
  horario: () => Promise<string>;
};

const quadro = () => new Promise((r) => requestAnimationFrame(r));
/** Depois disto vale o que estiver escolhido: o botão nunca fica preso esperando. */
const LIMITE_MS = 2500;

/** Horário na roleta, de 5 em 5 minutos. Só use em tela que já conferiu `useGlass()`. */
export function RoletaHora({ inicio, ref }: { inicio: string; ref: Ref<RoletaRef> }) {
  const caixa = useRef<HTMLDivElement>(null);
  const valor = useRef(inicio);
  useImperativeHandle(ref, () => ({
    async horario() {
      // Parada = o desenho não muda por seis quadros; aí o valor novo já foi avisado
      const fim = performance.now() + LIMITE_MS;
      let antes = caixa.current?.innerHTML;
      for (let iguais = 0; iguais < 6 && performance.now() < fim; ) {
        await quadro();
        const agora = caixa.current?.innerHTML;
        iguais = agora === antes ? iguais + 1 : 0;
        antes = agora;
      }
      return valor.current;
    },
  }));
  return (
    // A roleta gira com o dedo: sem o no-drag, a folha viria junto
    <div ref={caixa} data-vaul-no-drag="" className="grid gap-1 text-[13px] font-bold text-muted">
      <span>Horário</span>
      <Reserva
        fallback={<div className="h-[216px]" aria-busy="true" />}
        failed={
          <input
            type="time"
            aria-label="Horário"
            defaultValue={inicio}
            onChange={(e) => {
              if (e.target.value) valor.current = e.target.value.slice(0, 5);
            }}
            className="min-h-11 rounded-xl border border-line bg-white px-3 text-base text-fg"
          />
        }
      >
        <GlassDateReel
          mode="time"
          aria-label="Horário"
          className="roleta-vidro"
          defaultValue={inicio}
          minuteStep={5}
          hourCycle={24}
          locale="pt-BR"
          onValueChange={(v) => {
            if (v) valor.current = v.slice(0, 5);
          }}
        />
      </Reserva>
    </div>
  );
}
