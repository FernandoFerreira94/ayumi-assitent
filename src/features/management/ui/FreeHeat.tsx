"use client";

// No cliente por causa da Dica: elemento vindo do servidor chega embrulhado e a tela inteira caía em "Não foi possível carregar"
import { Dica } from "@/components/ui/Dica";
import type { Shift } from "../core";
import type { ManagementView } from "../load";

const WEEKDAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Semana começando na segunda, como na agenda; domingo no fim. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const SHIFTS: { key: Shift; label: string; phrase: string }[] = [
  { key: "manha", label: "Manhã", phrase: "de manhã" },
  { key: "tarde", label: "Tarde", phrase: "à tarde" },
  { key: "noite", label: "Noite", phrase: "à noite" },
];

/** Claro = sobra horário, escuro = lotado: a cor primária misturada ao fundo suave na proporção da ocupação. */
const shade = (pct: number | null) =>
  pct == null ? "var(--surface)" : `color-mix(in srgb, var(--primary) ${Math.max(6, pct)}%, var(--soft))`;

/**
 * Onde sobra horário (prancha tela 4): dia da semana × turno, só com os dias e turnos que têm expediente.
 * Só no tablet/desktop; no celular a dica de texto basta. Sem expediente no período, o cartão não aparece.
 */
export function FreeHeat({ heat }: { heat: ManagementView["heat"] }) {
  if (heat.length === 0) return null;
  const days = WEEK_ORDER.filter((d) => heat.some((c) => c.weekday === d));
  const shifts = SHIFTS.filter((s) => heat.some((c) => c.shift === s.key));
  const cell = (d: number, s: Shift) => heat.find((c) => c.weekday === d && c.shift === s);

  return (
    <section aria-labelledby="sobra-horario" className="glass hidden min-w-0 rounded-[1.75rem] px-5 py-4 md:block">
      {/* O atalho para Vagas fica no cartão da dica, logo abaixo (um só por tela) */}
      <h2 id="sobra-horario" className="pb-3 text-sm font-bold uppercase tracking-wide text-muted">
        Onde sobra horário
      </h2>
      <div
        role="table"
        aria-label="Ocupação por dia e turno"
        className="grid gap-1.5 text-xs font-bold text-muted"
        style={{ gridTemplateColumns: `auto repeat(${days.length}, minmax(0, 1fr))` }}
      >
        <div role="row" className="contents">
          <span role="columnheader" />
          {days.map((d) => (
            <span key={d} role="columnheader" className="text-center">
              {WEEKDAY[d]}
            </span>
          ))}
        </div>
        {shifts.map((s) => (
          <div key={s.key} role="row" className="contents">
            <span role="rowheader" className="self-center pr-1">
              {s.label}
            </span>
            {days.map((d) => {
              const c = cell(d, s.key);
              const text = c && `${WEEKDAY[d]} ${s.phrase}: ${c.pct == null ? "sem dado" : `${c.pct}% ocupado`}`;
              const box = (
                <span
                  key={d}
                  role="cell"
                  title={text}
                  aria-label={text ?? "fechado"}
                  className={`h-9 min-w-0 flex-1 rounded-lg ${c ? "" : "border border-dashed border-line"}`}
                  style={c ? { background: shade(c.pct) } : undefined}
                />
              );
              return text ? (
                <Dica key={d} text={text} side="top">
                  {box}
                </Dica>
              ) : (
                box
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs font-semibold text-muted">Claro = sobra horário · escuro = lotado</p>
    </section>
  );
}
