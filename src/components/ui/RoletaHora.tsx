"use client";

import { lazy, useImperativeHandle, useRef, type Ref } from "react";
import { Reserva } from "@/components/ui/Reserva";
import { useTranslations } from "next-intl";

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

/** Horário na roleta, de `passo` em `passo` minutos (5). Só use em tela que já conferiu `useGlass()`. */
export function RoletaHora({
  inicio,
  ref,
  passo = 5,
  rotulo,
  entrada = true,
  onChange,
}: {
  inicio: string;
  ref?: Ref<RoletaRef>;
  passo?: 5 | 15;
  rotulo?: string;
  /** A roleta entra girando na primeira vez que aparece. */
  entrada?: boolean;
  /** A cada parada, para a tela que avisa na hora (fora do expediente, pausa). */
  onChange?: (hora: string) => void;
}) {
  const t = useTranslations("ui");
  const caixa = useRef<HTMLDivElement>(null);
  const valor = useRef(inicio);
  const muda = (v: string) => {
    valor.current = v.slice(0, 5);
    onChange?.(valor.current);
  };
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
      <span>{rotulo ?? t("horario")}</span>
      <Reserva
        fallback={<div className="h-[216px]" aria-busy="true" />}
        failed={
          <input
            type="time"
            aria-label={rotulo ?? t("horario")}
            defaultValue={inicio}
            onChange={(e) => {
              if (e.target.value) muda(e.target.value);
            }}
            className="min-h-11 rounded-xl border border-line bg-white px-3 text-base text-fg"
          />
        }
      >
        <GlassDateReel
          mode="time"
          aria-label={rotulo ?? t("horario")}
          className="roleta-vidro"
          defaultValue={inicio}
          minuteStep={passo}
          intro={entrada}
          hourCycle={24}
          locale="pt-BR"
          onValueChange={(v) => {
            if (v) muda(v);
          }}
        />
      </Reserva>
    </div>
  );
}
