"use client";

// Botão Agendar no Liquid Glass. Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from "react";
import { flushSync } from "react-dom";
// Primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
import "@/components/ui/vidro-motor";
import { GlassActionButton } from "@/components/liquid-glass/glass-action-button";
import { sweepTo } from "@/components/ui/ondaVerde";
import type { Booking } from "./BookingOverlay";

export type AgendarRef = {
  /** Começa a agendar com estes dados: o botão passa a "Agendando" sem outro toque. */
  start: (fd: FormData) => void;
};

/** Se a onda travar no meio, o resultado aparece mesmo assim. */
const ONDA_MAX_MS = 4000;
/** Tempo do "Agendado" verde antes de a gota se soltar e ele virar "Ver na agenda". */
const VERDE_MS = 1300;

/**
 * Um botão só do começo ao fim: Confirmar agendamento, Agendando, Agendado e Ver na agenda (prancha 1).
 * A onda verde só sai quando o servidor confirmou; sem confirmação, o botão diz o próximo passo.
 */
export function AgendarGlass({
  ref,
  result,
  disabled,
  resetKey,
  onAsk,
  run,
  onLand,
  onNext,
  onReady,
}: {
  ref: Ref<AgendarRef>;
  result: Booking["result"];
  disabled: boolean;
  /** Muda quando o formulário volta (campo errado, horário reservado): o botão recomeça. */
  resetKey: number;
  /** Tocou no botão: o formulário confere, pergunta o que precisar e chama `start`. */
  onAsk: () => void;
  /** Agenda e devolve o resultado; null = voltou para o formulário. */
  run: (fd: FormData) => Promise<Booking["result"]>;
  /** Mostra o resultado salvo (atrás da onda). */
  onLand: (result: Booking["result"]) => void;
  /** Tocou depois do resultado: ver na agenda, escolher outro horário ou tentar de novo. */
  onNext: () => void;
  /** true quando já dá para usar; false ao sair da tela. */
  onReady: (ready: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const armed = useRef<FormData | null>(null);
  const button = () => box.current?.querySelector("button") ?? null;
  const ready = useEffectEvent(onReady);
  useEffect(() => {
    ready(true);
    return () => ready(false);
  }, []);
  useImperativeHandle(ref, () => ({
    start(fd) {
      armed.current = fd;
      button()?.click();
    },
  }));

  async function book() {
    const fd = armed.current;
    armed.current = null;
    const r = fd && (await run(fd));
    // Volta a gota sem onda; o texto do que fazer é o `errorLabel`
    if (!r || r.kind === "error") throw new Error("não agendou");
    await new Promise<void>((done) => {
      let landed = false;
      const land = () => {
        if (landed) return;
        landed = true;
        flushSync(() => onLand(r));
        done();
      };
      setTimeout(land, ONDA_MAX_MS);
      void sweepTo(button(), land).then((played) => played || land());
    });
  }

  const saved = result?.kind === "ok" || result?.kind === "warn";
  return (
    <div
      ref={box}
      className="flex justify-center"
      onClickCapture={(e) => {
        if (armed.current) return;
        e.preventDefault();
        e.stopPropagation();
        if (button()?.dataset.state === "pending") return;
        if (result) onNext();
        else if (!disabled) onAsk();
      }}
    >
      <GlassActionButton
        size="lg"
        material="tinted"
        className="agendar-vidro"
        disabled={disabled}
        resetKey={resetKey}
        resetAfter={VERDE_MS}
        pendingLabel="Agendando"
        successLabel="Agendado"
        errorLabel={result?.kind === "error" && result.code !== "SLOT_TAKEN" ? "Tentar de novo" : "Escolher outro horário"}
        onAction={book}
      >
        {saved ? "Ver na agenda" : "Confirmar agendamento"}
      </GlassActionButton>
    </div>
  );
}
