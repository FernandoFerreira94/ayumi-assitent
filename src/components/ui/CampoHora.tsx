"use client";

import { useId, useRef, useState, type ComponentProps } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { lugar } from "./Botao";
import { Folhinha } from "./Folhinha";
import { Icon } from "./Icon";
import { RoletaHora, type RoletaRef } from "./RoletaHora";
import { Vidro } from "./Vidro";
import { useTranslations } from "next-intl";

/**
 * Horário. Sem a chave do vidro é o `<select>` de sempre (`opcoes`, com a mesma `className`). Com ela, um botão de vidro
 * que abre a roleta numa folhinha. O rótulo vai em `ariaLabel`: num `<label>`, tocar na roleta reabriria o campo.
 */
export function CampoHora({
  ariaLabel,
  opcoes,
  value,
  defaultValue,
  onChange,
  name,
  passo = 5,
  className,
  ...select
}: {
  ariaLabel: string;
  /** Horários da lista do tema atual. */
  opcoes: readonly string[];
  /** HH:MM. Com `value`, quem manda é a tela; com `defaultValue` e `name`, o campo guarda e o `<form>` lê. */
  value?: string;
  defaultValue?: string;
  onChange?: (hora: string) => void;
  passo?: 5 | 15;
} & Pick<
  ComponentProps<"select">,
  "name" | "id" | "className" | "disabled" | "required" | "aria-invalid" | "aria-describedby"
>) {
  const t = useTranslations("ui");
  const glass = useGlass();
  const uid = useId();
  const [propria, setPropria] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const campo = useRef<HTMLButtonElement>(null);
  const roleta = useRef<RoletaRef>(null);
  const hora = value ?? propria;
  const mudar = (h: string) => {
    setPropria(h);
    onChange?.(h);
  };

  if (!glass)
    return (
      <select
        {...select}
        name={name}
        aria-label={ariaLabel}
        {...(value === undefined ? { defaultValue } : { value })}
        onChange={(e) => mudar(e.target.value)}
        className={className}
      >
        {opcoes.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
    );

  // Fechou com a roleta ainda girando: vale onde ela parar
  const fechar = async () => {
    const h = await roleta.current?.horario();
    if (h && h !== hora) mudar(h);
    setOpen(false);
    campo.current?.focus();
  };
  return (
    <div className={`relative ${lugar(className)}`}>
      {name ? <input type="hidden" name={name} value={hora} disabled={select.disabled} /> : null}
      <button
        ref={campo}
        type="button"
        id={select.id}
        disabled={select.disabled}
        aria-label={`${ariaLabel}: ${hora || "escolher"}`}
        aria-describedby={select["aria-describedby"]}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? uid : undefined}
        data-invalid={(select["aria-invalid"] && select["aria-invalid"] !== "false") || undefined}
        onClick={() => setOpen(true)}
        data-glass-host=""
        className="vidro vidro-claro campo-data w-full tabular-nums"
      >
        <Vidro parado />
        <Icon name="clock" size={18} className="shrink-0 text-primary-text" />
        <span>{hora || t("escolher")}</span>
      </button>
      {open ? (
        <Folhinha id={uid} ancora={campo} onClose={() => void fechar()} className="is-hora">
          <div role="dialog" aria-label={ariaLabel} className="grid gap-2">
            <RoletaHora ref={roleta} inicio={hora || "09:00"} passo={passo} rotulo={ariaLabel} entrada={false} />
            <button
              type="button"
              onClick={() => void fechar()}
              className="min-h-11 rounded-full bg-primary px-5 text-base font-bold text-on-primary"
            >
              {t("pronto")}
            </button>
          </div>
        </Folhinha>
      ) : null}
    </div>
  );
}
