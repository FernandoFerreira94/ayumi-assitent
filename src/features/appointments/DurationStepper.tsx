"use client";

import { Duracao, Quantidade } from "@/components/ui/Quantidade";
import { useGlass } from "@/features/glass/useGlass";
import { formatDuration } from "@/features/services/catalog";
import { DURATION_MAX, DURATION_MIN, stepDuration } from "./duration";

/** Duração deste atendimento (prancha D1): mesmo controle do cadastro de serviço, de 15 em 15 min. */
export function DurationStepper({
  minutes,
  changed,
  onChange,
}: {
  minutes: number;
  changed: boolean;
  onChange: (min: number | null) => void;
}) {
  const glass = useGlass();
  return (
    <div className="grid gap-1 pb-1">
      <span id="bk-duracao" className="text-xs font-bold uppercase tracking-wide text-muted">
        Duração
      </span>
      {glass ? (
        <Quantidade
          labelledBy="bk-duracao"
          texto={formatDuration(minutes)}
          menos={{ label: "Diminuir 15 minutos", disabled: minutes <= DURATION_MIN, onClick: () => onChange(stepDuration(minutes, -1)) }}
          mais={{ label: "Aumentar 15 minutos", disabled: minutes >= DURATION_MAX, onClick: () => onChange(stepDuration(minutes, 1)) }}
        >
          <Duracao minutes={minutes} />
        </Quantidade>
      ) : (
      <div
        role="group"
        aria-labelledby="bk-duracao"
        className="flex min-h-12 items-center gap-1 rounded-full border-[1.5px] border-line bg-surface p-1"
      >
        <button
          type="button"
          aria-label="Diminuir 15 minutos"
          disabled={minutes <= DURATION_MIN}
          onClick={() => onChange(stepDuration(minutes, -1))}
          className="grid size-11 place-items-center rounded-full bg-soft text-xl font-bold text-primary-text disabled:opacity-40"
        >
          −
        </button>
        <output aria-live="polite" className="flex-1 text-center text-[15px] font-bold text-fg tabular-nums">
          {formatDuration(minutes)}
        </output>
        <button
          type="button"
          aria-label="Aumentar 15 minutos"
          disabled={minutes >= DURATION_MAX}
          onClick={() => onChange(stepDuration(minutes, 1))}
          className="grid size-11 place-items-center rounded-full bg-soft text-xl font-bold text-primary-text disabled:opacity-40"
        >
          +
        </button>
      </div>
      )}
      {changed ? (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="min-h-11 justify-self-start text-sm font-bold text-primary-text"
        >
          Voltar ao padrão
        </button>
      ) : null}
    </div>
  );
}
