"use client";

import { createContext, type RefObject } from "react";
import type { MascotMood, MascotWeather } from "@/components/brand/Mascot";
import type { Pose } from "./poses";

/** O que a cena que está na tela pede ao palco: onde o mascote fica, o humor e quanto a folha mede. */
export type Pedido = {
  /** Identifica a cena (cada montagem é uma): é o que dispara a viagem do mascote. */
  id: string;
  pose: Pose;
  humor: MascotMood;
  olhar?: readonly [number, number];
  clima?: MascotWeather;
  /** Altura medida da folha (0 em `cena`). */
  folha: number;
  /** Altura do rodapé quando não há folha. */
  acoes: number;
};

export type PalcoApi = {
  publicar: (p: Pedido) => void;
  /** Verdadeiro até a primeira cena aparecer: nela o foco não vai ao título. */
  primeira: { current: boolean };
  /** Onde a cópia da cena que sai fica enquanto some (fora do React). */
  fantasmas: RefObject<HTMLDivElement | null>;
};

export const PalcoCtx = createContext<PalcoApi | null>(null);

const consulta = (q: string) => typeof matchMedia === "function" && matchMedia(q).matches;
export const semMovimento = () => consulta("(prefers-reduced-motion: reduce)");
/** A partir daqui a entrada volta às duas colunas de sempre, sem palco. */
export const telaLarga = () => consulta("(min-width: 1024px)");
