"use client";

import { formatBRL } from "@/lib/dates";
import { parseExtraCents, sanitizeMoneyInput } from "./pricing";

/** Mesmo campo da Observação no agendar. */
const field = "min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base font-semibold";
export const EXTRA_LABEL_MAX = 60;

/**
 * Campos da folha "Valor adicional" do agendar (prancha D1, ajuste do Fernando): descrição opcional e valor em R$ que só
 * aceita dígitos e vírgula (até 2 casas), com o teclado decimal do iPhone. Sem estado de "texto inválido":
 * letras nem entram. O Aplicar da folha usa `parseExtraCents` (vazio ou zero = desabilitado).
 */
export function ExtraFields({
  label,
  raw,
  onLabel,
  onRaw,
}: {
  label: string;
  raw: string;
  onLabel: (v: string) => void;
  onRaw: (v: string) => void;
}) {
  const cents = parseExtraCents(raw);
  return (
    <div className="grid gap-3">
      <label className="grid gap-1 text-sm font-bold">
        <span>
          Descrição <span className="font-semibold text-muted">(opcional)</span>
        </span>
        <input
          value={label}
          onChange={(e) => onLabel(e.target.value.slice(0, EXTRA_LABEL_MAX))}
          maxLength={EXTRA_LABEL_MAX}
          autoComplete="off"
          placeholder="Ex.: Hidratação"
          className={field}
        />
      </label>
      <label className="grid gap-1 text-sm font-bold">
        Valor
        <span className="flex min-h-14 items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-4 focus-within:border-primary">
          <span aria-hidden="true" className="text-base font-semibold text-muted">
            R$
          </span>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={raw}
            onChange={(e) => onRaw(sanitizeMoneyInput(e.target.value))}
            placeholder="0,00"
            aria-label="Valor adicional em reais"
            className="min-w-0 flex-1 bg-transparent text-center text-2xl font-bold tabular-nums outline-none"
          />
        </span>
      </label>
      {cents ? <p className="text-center text-sm font-semibold text-muted">+ {formatBRL(cents)} no total</p> : null}
    </div>
  );
}

/** Aplicar só com valor maior que zero. */
export const canApplyExtra = (raw: string) => parseExtraCents(raw) !== null;
