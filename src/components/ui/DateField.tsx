"use client";

import { useId, useState } from "react";
import { Calendario } from "@/components/ui/Calendario";
import { useSurfaceGlass } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { Vidro } from "@/components/ui/Vidro";
import { addDays } from "@/lib/dates";
import { useTranslations } from "next-intl";
import { useFormat } from "@/i18n/useFormat";

const chip =
  "flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-base font-bold transition-colors";
const chipOn = "bg-soft text-primary-text shadow-[inset_0_0_0_1.5px_var(--primary)]";
const chipOff = "bg-bg text-fg active:bg-soft md:hover:bg-soft/60";

/**
 * Campo de dia no padrão do app: atalhos Hoje e Ontem (ou Amanhã, com `ahead`) e um calendário redondo que abre ali mesmo
 * (no lugar do <input type="date"> nativo, que no desktop só abria pelo ícone e destoava do resto).
 * O valor (YYYY-MM-DD) vai num input oculto para o <form>.
 */
export function DateField({
  name,
  label,
  today,
  defaultValue,
  ahead = false,
}: {
  name: string;
  label: string;
  /** Hoje no fuso do estúdio (YYYY-MM-DD) */
  today: string;
  defaultValue?: string;
  /** Para datas futuras (ex.: bloquear horário): troca o atalho Ontem por Amanhã */
  ahead?: boolean;
}) {
  const datas = useFormat();
  const t = useTranslations("ui");
  const id = useId();
  const glass = useSurfaceGlass();
  const [value, setValue] = useState(defaultValue || today);
  const [open, setOpen] = useState(false);
  /** O vidro fica até o calendário terminar de recolher. */
  const [showing, setShowing] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  const near = addDays(today, ahead ? 1 : -1);
  const other = value !== today && value !== near;
  const pick = (d: string) => {
    setValue(d);
    setOpen(false);
  };

  /** Em vidro, a escolhida é roxa como nas outras pílulas de escolher. */
  const pill = (on: boolean, atual: string) =>
    glass
      ? { "data-glass-host": "", className: `vidro ${on ? "vidro-roxo" : "vidro-claro"} chip-vidro flex-1` }
      : { className: `${chip} ${atual}` };

  return (
    <div className="grid gap-1 text-sm font-bold">
      <span id={`${id}-label`}>{label}</span>
      <input type="hidden" name={name} value={value} />
      <div role="group" aria-labelledby={`${id}-label`} className="flex gap-2">
        <button
          type="button"
          aria-pressed={value === today}
          onClick={() => pick(today)}
          {...pill(value === today, value === today ? chipOn : chipOff)}
        >
          {glass ? <Vidro roxo={value === today} /> : null}
          {t("hoje")}
        </button>
        <button
          type="button"
          aria-pressed={value === near}
          onClick={() => pick(near)}
          {...pill(value === near, value === near ? chipOn : chipOff)}
        >
          {glass ? <Vidro roxo={value === near} /> : null}
          {t(ahead ? "amanha" : "ontem")}
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-cal`}
          onClick={() => {
            setMonth(value.slice(0, 7));
            setShowing(true);
            setOpen((o) => !o);
          }}
          {...pill(other, other ? chipOn : open ? "bg-soft text-primary-text" : chipOff)}
        >
          {glass ? <Vidro roxo={other} /> : null}
          <Icon name="calendar" size={18} />
          <span className="truncate">{other ? datas.shortDate(value).replace(/^\p{L}+\.?,\s*/u, "") : t("outroDia")}</span>
        </button>
      </div>

      <Calendario
        id={`${id}-cal`}
        open={open}
        shown={!glass || open || showing}
        onClosed={() => setShowing(false)}
        month={month}
        onMonth={setMonth}
        value={value}
        today={today}
        onPick={pick}
        box="mt-2"
      />
    </div>
  );
}
