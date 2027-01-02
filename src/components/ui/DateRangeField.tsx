"use client";

import { useId, useState } from "react";
import { Calendario, localToday } from "@/components/ui/Calendario";
import { useGlass } from "@/features/glass/useGlass";
import { Vidro } from "@/components/ui/Vidro";
import { Icon } from "@/components/ui/Icon";
import { useTranslations } from "next-intl";
import { useFormat } from "@/i18n/useFormat";

type Which = "start" | "end";

/**
 * Par de datas opcionais (início e fim) no mesmo calendário redondo do DateField, no lugar do <input type="date">
 * nativo. Valores em YYYY-MM-DD; vazio = sem data. O fim não aceita dia antes do início.
 */
export function DateRangeField({
  startLabel,
  endLabel,
  startsOn,
  endsOn,
  onStartsOn,
  onEndsOn,
  invalid,
  max,
  required = false,
}: {
  startLabel: string;
  endLabel: string;
  startsOn: string;
  endsOn: string;
  onStartsOn: (v: string) => void;
  onEndsOn: (v: string) => void;
  invalid?: string | null;
  max?: string;
  /** As duas datas são obrigatórias: sem o "Sem data". */
  required?: boolean;
}) {
  const datas = useFormat();
  const t = useTranslations("ui");
  const id = useId();
  const glass = useGlass();
  const [open, setOpen] = useState<Which | null>(null);
  const [month, setMonth] = useState("");
  const today = open ? localToday() : "";
  const value = open === "start" ? startsOn : endsOn;
  const min = open === "end" ? startsOn : "";

  const toggle = (w: Which) => {
    if (open === w) return setOpen(null);
    const v = w === "start" ? startsOn : endsOn;
    setMonth((v || (w === "end" && startsOn) || localToday()).slice(0, 7));
    setOpen(w);
  };
  const set = (v: string) => {
    (open === "start" ? onStartsOn : onEndsOn)(v);
    setOpen(null);
  };

  const trigger = (w: Which, label: string, v: string, bad: boolean) => (
    <div className="grid min-w-0 gap-1.5">
      <span id={`${id}-${w}`} className="text-sm font-bold">
        {label}
      </span>
      <button
        type="button"
        aria-labelledby={`${id}-${w}`}
        aria-expanded={open === w}
        aria-controls={`${id}-cal`}
        onClick={() => toggle(w)}
        data-glass-host={glass ? "" : undefined}
        data-invalid={(glass && bad) || undefined}
        className={
          glass
            ? `vidro vidro-claro campo-data w-full ${v ? "" : "is-vazio"}`
            : `flex min-h-12 w-full items-center gap-2 rounded-2xl border bg-surface px-3 text-base font-semibold ${
                open === w || bad ? "border-primary" : "border-line"
              } ${v ? "text-fg" : "text-muted"}`
        }
      >
        {glass ? <Vidro parado /> : null}
        <Icon name="calendar" size={18} />
        <span className="truncate">{v ? datas.shortDate(v).replace(/^\p{L}+\.?,\s*/u, "") : t("escolherDia")}</span>
      </button>
    </div>
  );

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        {trigger("start", startLabel, startsOn, invalid === "startsOn")}
        {trigger("end", endLabel, endsOn, invalid === "endsOn")}
      </div>
      <Calendario
        id={`${id}-cal`}
        open={!!open}
        month={month}
        onMonth={setMonth}
        value={value}
        today={today}
        min={min}
        max={open ? max : undefined}
        onPick={set}
      >
        {value && !required ? (
          <button type="button" onClick={() => set("")} className="mt-2 min-h-11 w-full rounded-full text-sm font-bold text-muted">
            {t("semData")}
          </button>
        ) : null}
      </Calendario>
    </div>
  );
}
