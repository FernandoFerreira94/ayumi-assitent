"use client";

import { useEffect, useId, useRef, useState } from "react";
import { normalizeName } from "@/features/services/catalog";
import { GlassFill } from "./GlassFill";
import { Icon } from "./Icon";
import { seguirVidro } from "./seguirVidro";
import { Vidro } from "./Vidro";
import { useTranslations } from "next-intl";

export type SelectOption = { id: string; label: string; hint?: string };

/**
 * Campo que abre a lista logo abaixo, com busca (prancha 14). O valor vai num input oculto para o <form>.
 * Só use em tela que já conferiu `useGlass()`.
 */
export function SelectBusca({
  name,
  label,
  options,
  defaultId,
  onChange,
}: {
  name: string;
  label: string;
  options: SelectOption[];
  defaultId: string;
  onChange?: (id: string) => void;
}) {
  const t = useTranslations("ui");
  const uid = useId();
  const [value, setValue] = useState(defaultId);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const escolhido = options.find((o) => o.id === value);
  const q = normalizeName(query);
  const lista = q ? options.filter((o) => normalizeName(o.label).includes(q)) : options;

  function abrir() {
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.id === value)));
    setOpen(true);
  }
  function fechar() {
    setOpen(false);
    campo.current?.focus();
  }
  function escolher(o: SelectOption | undefined) {
    if (!o) return;
    setValue(o.id);
    onChange?.(o.id);
    fechar();
  }

  useEffect(() => {
    if (!open) return;
    seguirVidro(painel.current);
    painel.current?.scrollIntoView({ block: "nearest" });
    // window na captura: chega antes do Esc da gaveta, que escuta no document
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      campo.current?.focus();
    };
    const toque = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("pointerdown", toque, true);
    return () => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("pointerdown", toque, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${uid}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, uid]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.min(lista.length - 1, Math.max(0, a + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter") {
      // Sem isto o Enter salvaria o formulário inteiro
      e.preventDefault();
      escolher(lista[active]);
    } else if (e.key === "Tab") setOpen(false);
  }

  return (
    <div ref={root} className="relative grid gap-1 text-sm font-bold">
      <span id={`${uid}-r`}>{label}</span>
      <input type="hidden" name={name} value={value} />
      <button
        ref={campo}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${uid}-r ${uid}-v`}
        onClick={() => (open ? setOpen(false) : abrir())}
        data-glass-host=""
        className="vidro vidro-claro select-campo"
      >
        <Vidro parado />
        <span id={`${uid}-v`} className="min-w-0 flex-1 truncate text-left">
          {escolhido?.label}
          {escolhido?.hint ? ` · ${escolhido.hint}` : ""}
        </span>
        <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <div ref={painel} data-glass-host="" className="select-painel" data-vaul-no-drag="">
          <GlassFill kind="clear" parado />
          <input
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${uid}-l`}
            aria-activedescendant={lista.length ? `${uid}-${active}` : undefined}
            aria-label={t("buscarLetra", { nome: label.toLowerCase() })}
            placeholder={t("buscarNome")}
            autoComplete="off"
            // No celular o teclado só abre quando a pessoa toca na busca
            autoFocus={window.matchMedia?.("(pointer: fine)").matches}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
            className="min-h-11 w-full rounded-2xl border px-4 text-base font-semibold"
          />
          {lista.length ? null : (
            <p role="status" className="px-3 py-4 text-center text-sm font-semibold text-muted">
              {t("nadaPara", { busca: query })}
            </p>
          )}
          <ul id={`${uid}-l`} role="listbox" aria-label={label} className="select-lista">
            {lista.map((o, i) => (
              <li
                key={o.id}
                id={`${uid}-${i}`}
                role="option"
                aria-selected={o.id === value}
                data-ativo={i === active || undefined}
                onClick={() => escolher(o)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold">{o.label}</span>
                  {o.hint ? <span className="block text-sm font-semibold text-muted">{o.hint}</span> : null}
                </span>
                {o.id === value ? <Icon name="check" size={20} /> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
