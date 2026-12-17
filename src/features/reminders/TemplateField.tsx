"use client";

import { useLayoutEffect, useRef } from "react";
import { insertToken, type TemplateVar } from "./template-insert";
import { TEMPLATE_MAX } from "./text";

/** Tocar aqui não tira o foco do texto: o teclado fica aberto e o botão não foge do dedo. Só `mousedown`, para a barra continuar rolando. */
export const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

/** Estado do campo de texto da mensagem, dividido entre a textarea e a barra de dados (que mora fora da área que rola). */
export function useTemplateField({
  value,
  onChange,
  vars,
}: {
  value: string;
  onChange: (v: string) => void;
  vars: TemplateVar[];
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null);

  // Depois de inserir, o cursor vai para logo depois do dado
  useLayoutEffect(() => {
    if (caret.current === null) return;
    ref.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  function insert(token: string) {
    const el = ref.current;
    if (!el) return;
    const next = insertToken(value, el.selectionStart, el.selectionEnd, token);
    if (!next) return;
    caret.current = next.caret;
    el.focus();
    onChange(next.text);
  }

  return {
    vars,
    insert,
    ref,
    fieldProps: {
      value,
      onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
    },
  };
}

export type TemplateFieldState = ReturnType<typeof useTemplateField>;

export function TemplateField({
  field,
  label,
  invalid = false,
}: {
  field: TemplateFieldState;
  label: string;
  invalid?: boolean;
}) {
  const { ref, fieldProps } = field;
  return (
    <label className="grid min-w-0 gap-1 text-sm font-bold">
      {label}
      <textarea
        ref={ref}
        {...fieldProps}
        rows={8}
        maxLength={TEMPLATE_MAX}
        aria-invalid={invalid}
        className={`min-h-52 w-full resize-y rounded-3xl border px-5 py-3 text-base font-semibold leading-6`}
      />
    </label>
  );
}

/** Atalhos de dados, sempre embaixo do texto e quebrando linha, em qualquer tamanho de tela. */
export function InsertBar({ field }: { field: TemplateFieldState }) {
  return (
    <div
      role="toolbar"
      aria-label="Inserir dado"
      className="flex flex-wrap gap-1.5"
    >
      {field.vars.map((v) => (
        <button
          key={v.token}
          type="button"
          onMouseDown={keepFocus}
          onClick={() => field.insert(v.token)}
          title={v.hint}
          aria-label={`Inserir ${v.hint}`}
          className="min-h-11 rounded-full bg-soft px-3.5 text-sm font-bold text-primary-text"
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}
