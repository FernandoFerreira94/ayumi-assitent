import { useEffect, useState } from "react";

/**
 * Validade do código de pareamento. A Evolution 2.3.7 usa `qrTimeout: 45_000`: a cada QR novo ela pede
 * outro código e o anterior deixa de valer. O back não devolve a expiração, então o app conta a partir de
 * quando recebeu o código, com margem (rede + atraso da Evolution): mostra 40 s, não 45.
 */
export const PAIRING_CODE_TTL_MS = 45_000;
export const PAIRING_MARGIN_MS = 5_000;
export const PAIRING_SHOWN_MS = PAIRING_CODE_TTL_MS - PAIRING_MARGIN_MS;
/** Últimos 10 s: texto e barra em `--wait` e ícone de alerta. */
export const PAIRING_ENDING_MS = 10_000;

export type PairingPhase = "valid" | "ending" | "expired";

export type PairingTimer = {
  phase: PairingPhase;
  /** Segundos inteiros que faltam (arredonda para cima: 0:01 até vencer de fato). */
  seconds: number;
  /** "0:38" */
  clock: string;
  /** 0..1 em passos de 1 s, para a barra. */
  progress: number;
};

export const formatClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, "0")}`;

/** Prazo do código recebido agora. */
export const pairingExpiresAt = (receivedAt: number) => receivedAt + PAIRING_SHOWN_MS;

/** Estado do timer sempre a partir do relógio (Date.now), nunca de um contador que desconta. */
export function pairingTimer(expiresAt: number, now: number, total = PAIRING_SHOWN_MS): PairingTimer {
  const remaining = Math.max(0, expiresAt - now);
  const seconds = Math.ceil(remaining / 1000);
  const phase: PairingPhase = remaining <= 0 ? "expired" : remaining <= PAIRING_ENDING_MS ? "ending" : "valid";
  return { phase, seconds, clock: formatClock(seconds), progress: Math.min(1, (seconds * 1000) / total) };
}

/**
 * Relógio para o timer: atualiza 4x por segundo enquanto há prazo correndo e na volta do app para a
 * frente (`visibilitychange`), porque o iPhone congela os timers com a tela em segundo plano.
 */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 250);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active]);
  return now;
}
