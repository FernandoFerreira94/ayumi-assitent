"use client";

import { useTranslations } from "next-intl";
import { createContext, useContext, useState, type AriaAttributes, type ReactNode } from "react";
import { Mascot, type MascotMood, type MascotWeather } from "@/components/brand/Mascot";
import { BotaoPalco, VoltarPalco } from "@/components/entrada/BotaoPalco";
import { Cena } from "@/components/entrada/Cena";
import { Palco } from "@/components/entrada/Palco";
import type { Pose } from "@/components/entrada/poses";
import { Botao } from "@/components/ui/Botao";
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
  const t = useTranslations("entrada");
  const hidden = useContext(HiddenDots);
  const shownDots = dots.filter((d) => !hidden.includes(d));
  const states = dotStates(step, shownDots);
  const at = states.indexOf("now");
  const total = shownDots.length;
  return (
    <div className="pal-passos flex min-w-0 flex-1 items-center gap-2.5 px-1.5">
      <ol
        className="flex min-w-0 flex-1 items-center gap-1"
        aria-label={at >= 0 ? t("barra.passo", { n: at + 1, total }) : t("barra.concluidos")}
      >
        {states.map((s, i) => (
          <li
            key={i}
            aria-current={s === "now" ? "step" : undefined}
            data-estado={s}
          />
        ))}
      </ol>
      {at >= 0 ? (
        <span aria-hidden="true" className="shrink-0 text-xs font-bold tabular-nums">
          {t("barra.contagem", { n: at + 1, total })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Saída da entrada: ninguém fica preso no primeiro acesso. Sai da conta e volta ao login; o que já foi salvo fica
 * guardado e a entrada recomeça no próximo login.
 */
export function LeaveEntry({ label }: { label?: string }) {
  const t = useTranslations("entrada");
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
      {busy ? t("saindo") : (label ?? t("sair"))}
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

/** O palco da entrada inteira: fundo, mascote e folha ficam; cada passo (`EntryScreen`) é uma cena dentro dele. */
export function EntryStage({ children }: { children: ReactNode }) {
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-2 lg:gap-6 lg:p-6">
      <EntryPanel />
      <main>
        <Palco inicio="espia">{children}</Palco>
      </main>
    </div>
  );
}

/**
 * Um passo da entrada: barra de progresso, Voltar e "Pular" no alto, título, e o conteúdo e as ações na folha. Quem dá
 * o lugar e o humor do mascote é o passo. Ao trocar de tela o foco vai para o título, para o leitor de tela anunciar.
 */
export function EntryScreen({
  step,
  dots = DOT_STEPS,
  pose = "senta",
  humor,
  clima,
  title,
  texto,
  how,
  onSkip,
  onBack,
  skipLabel,
  leaveLabel,
  children,
  actions,
}: {
  step: EntryStep;
  dots?: readonly DotStep[];
  pose?: Pose;
  humor?: MascotMood;
  clima?: MascotWeather;
  title: string;
  /** Uma frase abaixo do título; o resto da explicação mora em "Como funciona?". */
  texto?: string;
  /** Explicação da tela, que mora na folha "Como funciona?". Sem ela, não há link. */
  how?: ReactNode;
  onSkip?: () => void;
  /** Volta à tela anterior (aparece no alto, à esquerda). */
  onBack?: () => void;
  skipLabel?: string;
  /** Rótulo da saída quando a tela está num idioma diferente do que o app usa (escolha de idioma). */
  leaveLabel?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const t = useTranslations("entrada");
  return (
    <Cena
      pose={pose}
      humor={humor}
      clima={clima}
      titulo={title}
      texto={
        texto || how ? (
          <>
            {texto ? <p>{texto}</p> : null}
            {how ? <HowSheet title={title}>{how}</HowSheet> : null}
          </>
        ) : null
      }
      topo={
        step === "done" ? null : (
          <>
            {onBack ? <VoltarPalco onClick={onBack} /> : null}
            <Progress step={step} dots={dots} />
            {onSkip && canSkip(step) ? <BotaoPalco onClick={onSkip}>{skipLabel ?? t("pular")}</BotaoPalco> : null}
          </>
        )
      }
      acoes={
        <>
          {actions}
          {step === "done" || canSkip(step) ? null : <LeaveEntry label={leaveLabel} />}
        </>
      }
    >
      {children}
    </Cena>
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

/** Segunda opção com o mesmo peso de escolha (vidro claro): ex. "Usar só a agenda do Bubbly". */
export function SecondaryButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Botao
      type="button"
      onClick={onClick}
      className="btn-glass flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-bold"
    >
      {children}
    </Botao>
  );
}

export function LinkButton({ children, onClick, ...props }: { children: ReactNode; onClick: () => void } & AriaAttributes) {
  return (
    <button type="button" {...props} onClick={onClick} className="min-h-11 rounded-full px-4 text-sm font-bold text-primary-text">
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
