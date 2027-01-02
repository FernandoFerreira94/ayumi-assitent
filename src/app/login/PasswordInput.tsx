"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { PASSWORD_RULES, generatePassword } from "@/lib/password";

/** Campo de texto das telas de entrar (16px+, sem zoom do iOS). */
export const LOGIN_INPUT =
  "min-h-13 w-full rounded-2xl border-[1.5px] border-line bg-surface px-4 text-base font-semibold transition-[border-color,box-shadow] focus:border-primary focus:shadow-[0_0_0_4px_var(--soft)] focus:outline-none aria-invalid:border-fail";

export function passwordStrength(v: string): { pct: number; key: "vazia" | "forte" | "razoavel" | "fraca"; color: string } {
  let s = 0;
  if (v.length >= 8) s++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++;
  if (/\d/.test(v)) s++;
  if (/[^A-Za-z0-9]/.test(v)) s++;
  if (!v) return { pct: 0, key: "vazia", color: "var(--line)" };
  if (s >= 3) return { pct: s * 25, key: "forte", color: "var(--ok)" };
  if (s === 2) return { pct: 50, key: "razoavel", color: "var(--wait)" };
  return { pct: 25, key: "fraca", color: "var(--fail)" };
}

type Props = {
  id: string;
  label: string;
  autoComplete: string;
  placeholder: string;
  /** Mostra a barra de força (senha nova). */
  meter?: boolean;
  /** Senha do cadastro: lista do que a senha precisa ter (marca ao vivo) e botão "Sugerir senha forte". */
  rules?: boolean;
  /** Depois de sugerir a senha (o formulário mostra a senha e avisa para salvar). */
  onGenerated?: () => void;
  show: boolean;
  onToggle: () => void;
  /** A Bolha tapa os olhos com o foco na senha e espia quando ela está à mostra. */
  onFocusChange?: (focused: boolean) => void;
  invalid?: boolean | null;
  autoFocus?: boolean;
};

/** Senha com botão de olho (mantém o foco no campo) e, na senha nova, a barra de força. */
export function PasswordInput({
  id,
  label,
  autoComplete,
  placeholder,
  meter,
  rules,
  onGenerated,
  show,
  onToggle,
  onFocusChange,
  invalid,
  autoFocus,
}: Props) {
  const t = useTranslations("login");
  const [strength, setStrength] = useState(() => passwordStrength(""));
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  function suggest() {
    const el = ref.current;
    if (!el) return;
    const pw = generatePassword();
    el.value = pw;
    setValue(pw);
    onGenerated?.();
  }
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="pl-1.5 text-xs font-bold text-muted">
        {label}
      </label>
      <CampoVidro className="relative">
        <input
          ref={ref}
          id={id}
          name={id}
          type={show ? "text" : "password"}
          required
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={invalid ? true : undefined}
          className={`${LOGIN_INPUT} pr-12`}
          onFocus={() => onFocusChange?.(true)}
          onBlur={() => onFocusChange?.(false)}
          aria-describedby={rules ? `${id}-rules` : undefined}
          onInput={
            meter || rules
              ? (e) => {
                  const v = e.currentTarget.value;
                  if (meter) setStrength(passwordStrength(v));
                  if (rules) setValue(v);
                }
              : undefined
          }
        />
        <button
          type="button"
          aria-label={show ? t("olho.esconder") : t("olho.mostrar")}
          aria-pressed={show}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggle}
          className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-muted"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {show ? <path d="M4 4l16 16" /> : null}
          </svg>
        </button>
      </CampoVidro>
      {meter ? (
        <div className="flex items-center gap-2 pl-1.5 text-xs font-semibold text-muted">
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
            <i
              className="block h-full rounded-full transition-all duration-300"
              style={{ width: `${strength.pct}%`, background: strength.color }}
            />
          </span>
          <span aria-live="polite">{t(`forca.${strength.key}`)}</span>
        </div>
      ) : null}
      {rules ? (
        <div className="grid gap-2 pl-1.5 pt-0.5">
          <PasswordRulesList id={`${id}-rules`} value={value} />
          <SuggestPasswordButton onSuggest={suggest} />
        </div>
      ) : null}
    </div>
  );
}

/** Lista ao vivo do que a senha nova precisa ter (marca em verde o que já cumpre). */
export function PasswordRulesList({ id, value }: { id: string; value: string }) {
  const t = useTranslations("login.regras");
  return (
    <ul id={id} className="grid gap-1 text-xs font-semibold sm:grid-cols-2" aria-label={t("titulo")}>
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(value);
        return (
          <li key={r.key} className={`flex items-center gap-1.5 transition-colors ${ok ? "text-ok" : "text-muted"}`}>
            <span
              aria-hidden="true"
              className={`grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] transition-colors ${
                ok ? "border-ok bg-ok text-white" : "border-line"
              }`}
            >
              {ok ? (
                <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="3.5">
                  <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : null}
            </span>
            {t(r.key)}
            <span className="sr-only">{ok ? t("ok") : t("falta")}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Botão "Sugerir senha forte" (quem usa gera a senha com `generatePassword`). */
export function SuggestPasswordButton({ onSuggest }: { onSuggest: () => void }) {
  const t = useTranslations("login");
  return (
    <button
      type="button"
      onClick={onSuggest}
      className="flex min-h-11 items-center gap-1.5 self-start justify-self-start rounded-xl px-1.5 text-sm font-bold text-primary-text"
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 3l1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8z" strokeLinejoin="round" />
        <path d="M19 15l.8 1.9 1.9.8-1.9.8L19 20.4l-.8-1.9-1.9-.8 1.9-.8z" strokeLinejoin="round" />
      </svg>
      {t("sugerir")}
    </button>
  );
}
