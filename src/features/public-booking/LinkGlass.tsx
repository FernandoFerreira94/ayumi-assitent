"use client";

import { createContext, lazy, Suspense, useContext, type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

/**
 * Liquid Glass do link: cada peça aqui tem os dois visuais. Sem a chave sai o HTML de sempre e nada do kit é baixado.
 * O valor vem do servidor (`linkGlass`), então a página já nasce no visual certo, sem trocar na frente do cliente.
 */
const LinkGlassContext = createContext(false);
export const LinkGlassProvider = LinkGlassContext.Provider;
export const useLinkGlass = () => useContext(LinkGlassContext);

const GlassLayer = lazy(() => import("@/components/liquid-glass/glass-layer").then((m) => ({ default: m.GlassLayer })));
const GlassLens = lazy(() => import("@/components/liquid-glass/glass-lens").then((m) => ({ default: m.GlassLens })));
const GlassStepper = lazy(() => import("@/components/liquid-glass/glass-stepper"));
const GlassChips = lazy(() => import("@/components/liquid-glass/glass-chips"));
/** Baixa as casas do código antes de elas aparecerem: trocar o campo com a pessoa digitando tiraria o foco. */
export const loadCodeField = () => import("@/components/liquid-glass/glass-code-input");
const GlassCodeInput = lazy(loadCodeField);

/** Sobre cartão branco o vidro claro padrão parece afundado e cinza: menos sombra por dentro e uma linha fina na borda. */
const LIGHT = {
  frostMix: 0.6,
  outlineColor: "#2a1f66",
  outlineAlpha: 0.14,
  outlineWidth: 0.85,
  inner: 0.2,
  reflection: 0.2,
  caustic: 0.2,
  rim: 0.75,
  mirror: 0.25,
  shadow: 0.7,
  shadowSoftness: 2,
} as const;

const chip =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";

/** O vidro de um grupo ou campo; o elemento de fora leva `data-glass-host`. */
export function Surface() {
  return (
    <Suspense fallback={null}>
      <GlassLayer tint={0.82} blur={3.5} swell={false} optics={LIGHT} />
    </Suspense>
  );
}

/** `className` é o visual de hoje; `glass`, o tamanho no vidro. */
export function LinkButton({
  tone = "light",
  className,
  glass: size = "",
  children,
  ...rest
}: { tone?: "primary" | "light"; className?: string; glass?: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const glass = useLinkGlass();
  if (!glass)
    return (
      <button type="button" {...rest} className={className}>
        {children}
      </button>
    );
  return (
    <button type="button" {...rest} data-glass-host="" className={`link-botao ${tone === "primary" ? "link-botao-roxo" : "link-botao-claro"} ${size}`}>
      <Suspense fallback={null}>
        {tone === "primary" ? <GlassLayer material="tinted" pull={false} /> : <GlassLayer tint={0.8} optics={LIGHT} pull={false} />}
      </Suspense>
      {children}
    </button>
  );
}

/** Campo de texto: o <input> é sempre o nativo. */
export function LinkField({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  if (!useLinkGlass()) return <input {...rest} className={className} />;
  return (
    <span data-glass-host="" className="link-campo">
      <Surface />
      <input {...rest} />
    </span>
  );
}

type Option<T extends string> = { value: T; label: ReactNode; disabled?: boolean };

/** Uma escolha entre várias. No vidro, uma só lente no grupo corre até a opção tocada (uma por opção pesaria no celular). */
export function Choice<T extends string>({
  label,
  value,
  options,
  onPick,
  disabled,
  layout = "wrap",
}: {
  label: string;
  value: T | null;
  options: Option<T>[];
  onPick: (value: T) => void;
  disabled?: boolean;
  /** `days`: uma linha que rola para o lado; `times`: colunas no vidro. */
  layout?: "wrap" | "days" | "times";
}) {
  const glass = useLinkGlass();
  if (!glass)
    return (
      <div role="group" aria-label={label} data-vaul-no-drag="" className={layout === "days" ? "-mx-1 flex gap-2 overflow-x-auto p-1" : "flex flex-wrap gap-2"}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            disabled={disabled || o.disabled}
            onClick={() => onPick(o.value)}
            className={layout === "days" ? `${chip} flex-none flex-col gap-0 py-1 leading-tight` : chip}
          >
            {o.label}
          </button>
        ))}
      </div>
    );

  // Teclado de um grupo de rádio: Tab entra uma vez e as setas andam entre as opções
  const active = Math.max(0, options.findIndex((o) => o.value === value));
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || disabled) return;
    e.preventDefault();
    const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
    const free = options.filter((o) => !o.disabled);
    const at = radios.indexOf(e.target as HTMLElement);
    const next = (at + step + radios.length) % radios.length;
    radios[next]?.focus();
    onPick(free[next].value);
  }
  const group = (
    <div role="radiogroup" aria-label={label} data-glass-host="" onKeyDown={onKeyDown} className={`link-escolha link-escolha-${layout}`}>
      <Suspense fallback={null}>
        <GlassLens value={value} orientation="horizontal" />
      </Suspense>
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={i === active ? 0 : -1}
          disabled={disabled || o.disabled}
          onClick={() => onPick(o.value)}
          className="link-opcao"
        >
          {o.value === value ? <span aria-hidden="true" data-glass-highlight="" className="link-marca" /> : null}
          <span className={`relative z-20 ${layout === "days" ? "grid justify-items-center leading-tight" : ""}`}>{o.label}</span>
        </button>
      ))}
    </div>
  );
  return layout === "days" ? (
    <div data-vaul-no-drag="" className="link-trilho">
      {group}
    </div>
  ) : (
    group
  );
}

/** Várias opções ao mesmo tempo (dias e turnos da lista de espera). */
export function MultiChoice<T extends string>({ label, value, options, onChange }: { label: string; value: T[]; options: { value: T; label: string }[]; onChange: (value: T[]) => void }) {
  const glass = useLinkGlass();
  const plain = (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button key={o.value} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])} className={chip}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
  if (!glass) return plain;
  return (
    <Suspense fallback={plain}>
      <GlassChips
        aria-label={label}
        options={options}
        value={value}
        onValueChange={(v) => onChange(v as T[])}
        selectedClassName="bg-primary text-on-primary"
        className="link-chips"
      />
    </Suspense>
  );
}

const STEPS = [{ label: "Serviço" }, { label: "Horário" }, { label: "Confirmar" }];

/** Etapas do agendamento, só no vidro. `current` 3 = tudo concluído. */
export function Steps({ current }: { current: 0 | 1 | 2 | 3 }) {
  if (!useLinkGlass()) return null;
  return (
    <div className="min-h-[68px]">
      <Suspense fallback={null}>
        <GlassStepper steps={STEPS} current={current} aria-label="Etapas do agendamento" beadClassName="bg-primary text-on-primary" className="link-etapas" />
      </Suspense>
    </div>
  );
}

const CODE = "Código que chegou no WhatsApp";

/** Código de 6 números. No vidro, o último número já confere (`onComplete`). */
export function CodeField({ value, onChange, onComplete, disabled, className }: { value: string; onChange: (code: string) => void; onComplete: (code: string) => void; disabled: boolean; className: string }) {
  const glass = useLinkGlass();
  const hint = <span className="text-xs font-semibold text-muted">O código vale 10 minutos.</span>;
  const plain = (
    <label className="grid gap-1 text-sm font-bold">
      {CODE}
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(next);
          // Vidro ainda carregando (código colado ou preenchido pelo celular): confere do mesmo jeito
          if (glass && next.length === 6 && next !== value) onComplete(next);
        }}
        placeholder="000000"
        className={`${className} tracking-[0.4em]`}
      />
      {hint}
    </label>
  );
  if (!glass) return plain;
  return (
    <Suspense fallback={plain}>
      <div className="grid gap-2 text-sm font-bold">
        <span aria-hidden="true">{CODE}</span>
        <GlassCodeInput aria-label={CODE} name="code" value={value} onValueChange={onChange} onComplete={onComplete} disabled={disabled} tint={0.86} className="link-codigo" />
        {hint}
      </div>
    </Suspense>
  );
}

/** Verde do "confirmado", do fundo para a frente da onda. */
const WAVE = ["#0f7a4f", "#22a56f", "#7fdcb2", "#d6f7e6"];

/**
 * Onda verde que sai do botão e revela a tela nova. Devolve false quando não dá para tocar
 * (movimento reduzido, sem WebGL2 ou navegador antigo): quem chama troca a tela direto.
 */
export async function sweepTo(button: Element | null, change: () => void): Promise<boolean> {
  if (!button) return false;
  try {
    const { sweepFrom, sweepPage } = await import("@/components/liquid-glass/glass-sweep");
    return sweepPage({ ...sweepFrom(button, "center"), colors: WAVE, work: Promise.resolve(), change });
  } catch {
    return false;
  }
}
