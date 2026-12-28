"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { Botao } from "@/components/ui/Botao";
import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { Wordmark } from "@/components/brand/Wordmark";
import { signOutAndReload } from "@/components/nav/SignOutButton";
import { HowSheet } from "./HowSheet";
import { canSkip, DOT_STEPS, dotStates, type DotStep, type EntryStep } from "./steps";

/** Trechos que este aparelho não mostra (avisos sem suporte): saem da barra e da contagem. */
export const HiddenDots = createContext<readonly DotStep[]>([]);

/**
 * Barra de progresso (eram pontinhos; com 8 telas viraram trechos): os de trás cheios, o atual em lilás e
 * "N de M" ao lado, para a pessoa saber quanto falta.
 */
function Progress({ step, dots }: { step: EntryStep; dots: readonly DotStep[] }) {
  const hidden = useContext(HiddenDots);
  const shownDots = dots.filter((d) => !hidden.includes(d));
  const states = dotStates(step, shownDots);
  const at = states.indexOf("now");
  const total = shownDots.length;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5">
      <ol
        className="flex min-w-0 flex-1 items-center gap-1"
        aria-label={at >= 0 ? `Passo ${at + 1} de ${total}` : "Passos concluídos"}
      >
        {states.map((s, i) => (
          <li
            key={i}
            aria-current={s === "now" ? "step" : undefined}
            className={`h-1.5 min-w-0 flex-1 rounded-full transition-colors ${
              s === "now" ? "bg-primary/45" : s === "done" ? "bg-primary" : "bg-line"
            }`}
          />
        ))}
      </ol>
      {at >= 0 ? (
        <span aria-hidden="true" className="shrink-0 text-xs font-bold tabular-nums text-muted">
          {at + 1} de {total}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Saída da entrada: ninguém fica preso no primeiro acesso. Sai da conta e volta ao login; o que já foi salvo fica
 * guardado e a entrada recomeça no próximo login.
 */
export function LeaveEntry() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        if (!(await signOutAndReload())) setBusy(false);
      }}
      className="min-h-11 justify-self-center rounded-full px-4 text-sm font-bold text-muted disabled:opacity-70"
    >
      {busy ? "Saindo…" : "Sair e terminar depois"}
    </button>
  );
}

/** Painel do desktop (mesmo do login): o mascote grande de um lado, a entrada do outro. Só enfeite. */
function EntryPanel() {
  return (
    <aside className="login-panel hidden lg:flex" aria-hidden="true">
      <span className="text-[2.25rem]">
        <Wordmark className="!text-white" />
      </span>
      <div className="my-auto grid justify-items-center">
        <span className="login-hop">
          <Mascot size={233} />
        </span>
        <span className="login-panel-shadow" />
      </div>
    </aside>
  );
}

/**
 * Moldura das telas da entrada (mesma da prancha): barra de progresso e "Pular" no alto, título, desenho no meio e as
 * ações embaixo. Ao trocar de tela o foco vai para o título, para o leitor de tela anunciar o passo novo.
 */
export function EntryScreen({
  step,
  dots = DOT_STEPS,
  align = "center",
  title,
  icon,
  how,
  onSkip,
  onBack,
  skipLabel = "Pular",
  children,
  actions,
}: {
  step: EntryStep;
  dots?: readonly DotStep[];
  /** Formulário longo (Seu salão) começa no topo; o restante centra a arte. */
  align?: "center" | "start";
  title: string;
  /** Quadradinho colorido acima do título, para dizer do que se trata antes de ler. */
  icon?: { name: IconName; tint: Tint };
  /** Explicação da tela, que mora na folha "Como funciona?". Sem ela, não há link. */
  how?: ReactNode;
  onSkip?: () => void;
  /** Volta à tela anterior (aparece no alto, à esquerda). */
  onBack?: () => void;
  skipLabel?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step, title]);
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-2 lg:gap-6 lg:p-6">
      <EntryPanel />
      <main className="entry-main mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-[calc(env(safe-area-inset-top)+16px)] lg:min-h-0">
        <div className="flex h-11 items-center justify-between gap-3">
          {onBack ? (
            <button type="button" onClick={onBack} className="-ml-2 min-h-11 rounded-full px-3 text-sm font-bold text-muted">
              Voltar
            </button>
          ) : null}
          {step === "done" ? <span /> : <Progress step={step} dots={dots} />}
          {onSkip && canSkip(step) ? (
            <button type="button" onClick={onSkip} className="min-h-11 rounded-full px-4 text-sm font-bold text-muted">
              {skipLabel}
            </button>
          ) : (
            <span />
          )}
        </div>
        <header className="grid justify-items-center gap-2 px-1 pt-4 text-center">
          {icon ? <IconTile name={icon.name} tint={icon.tint} size="lg" /> : null}
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold leading-tight !outline-none">
            {title}
          </h1>
          {how ? <HowSheet title={title}>{how}</HowSheet> : null}
        </header>
        <div
          className={`grid flex-1 justify-items-center gap-4 py-5 ${align === "start" ? "content-start" : "content-center"}`}
        >
          {children}
        </div>
        <div className="entry-dock grid gap-2">
          {actions}
          {step === "done" || canSkip(step) ? null : <LeaveEntry />}
        </div>
      </main>
    </div>
  );
}

/** Botão principal (vidro lavanda), largo e redondo como os do app. */
export function PrimaryButton({
  children,
  onClick,
  busy,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <Botao
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      aria-busy={busy}
      className="btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-bold disabled:opacity-70"
    >
      {busy ? <span className="spin" aria-hidden="true" /> : null}
      {children}
    </Botao>
  );
}

/** Segunda opção com o mesmo peso de escolha (contorno de vidro): ex. "Usar só a agenda do Bubbly". */
export function SecondaryButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-bold text-primary-text"
    >
      {children}
    </button>
  );
}

export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="min-h-11 rounded-full px-4 text-sm font-bold text-primary-text">
      {children}
    </button>
  );
}

/** Linha de aviso que não trava: diz o que aconteceu e onde ligar depois. */
export function Note({ tone = "soft", children }: { tone?: "soft" | "wait"; children: ReactNode }) {
  return (
    <p
      role="status"
      className={`rounded-[1.25rem] px-4 py-3 text-sm font-semibold leading-snug ${
        tone === "wait" ? "bg-wait-bg text-wait" : "bg-soft text-primary-text"
      }`}
    >
      {children}
    </p>
  );
}

export const Fine = ({ children }: { children: ReactNode }) => (
  <p className="min-h-5 text-center text-xs font-semibold text-muted">{children}</p>
);
