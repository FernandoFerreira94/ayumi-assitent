"use client";

import { useId, useState } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Calendario, localToday } from "./Calendario";
import { lugar } from "./Botao";
import { Icon } from "./Icon";
import { Vidro } from "./Vidro";
import { useTranslations } from "next-intl";
import { useFormat } from "@/i18n/useFormat";

/**
 * Campo de um dia só. Com a chave do vidro é um botão de vidro que abre o calendário redondo do app; sem ela é o <input type="date"> de sempre,
 * com a mesma `className`. Devolve o campo e o calendário lado a lado: num `grid` ou `flex-wrap`, o calendário ocupa a
 * linha de baixo inteira. O rótulo vai em `ariaLabel`: dentro de um <label>, tocar num dia reabriria o calendário.
 */
export function CampoDia({
  ariaLabel,
  value,
  onChange,
  min,
  max,
  required,
  invalid,
  name,
  className,
}: {
  ariaLabel: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (date: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  invalid?: boolean;
  /** Para o <form> que lê o campo pelo nome. */
  name?: string;
  className?: string;
}) {
  const datas = useFormat();
  const t = useTranslations("ui");
  const id = useId();
  const glass = useGlass();
  const [open, setOpen] = useState(false);
  /** O calendário fica montado até terminar de recolher. */
  const [shown, setShown] = useState(false);
  const [month, setMonth] = useState("");
  if (!glass)
    return (
      <input
        type="date"
        aria-label={ariaLabel}
        name={name}
        value={value}
        min={min}
        max={max}
        required={required}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        className={className}
      />
    );
  return (
    <>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        type="button"
        aria-label={`${ariaLabel}: ${value ? datas.shortDate(value) : t("escolherRotulo")}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setMonth((value || localToday()).slice(0, 7));
          setShown(true);
          setOpen(!open);
        }}
        data-glass-host=""
        data-invalid={invalid || undefined}
        className={`vidro vidro-claro campo-data ${lugar(className)}`}
      >
        <Vidro parado />
        <Icon name="calendar" size={18} className="shrink-0 text-primary-text" />
        <span className="truncate">{value ? datas.shortDate(value) : t("escolherDia")}</span>
      </button>
      <Calendario
        id={id}
        open={open}
        shown={open || shown}
        onClosed={() => setShown(false)}
        month={month}
        onMonth={setMonth}
        value={value}
        today={shown ? localToday() : ""}
        min={min}
        max={max}
        onPick={(d) => {
          onChange(d);
          setOpen(false);
        }}
        className="order-last col-span-full w-full basis-full"
      />
    </>
  );
}
