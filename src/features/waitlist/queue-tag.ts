import type { OfferStage } from "./answer-rules";

/** Situação da oferta pelo WhatsApp em palavras da dona: `w` (âmbar) pede atenção, `p` (lilás) é neutro. */
export function offerTag(offer: { stage: OfferStage; at?: Date } | null): { label: string; tone: "w" | "p" } {
  switch (offer?.stage) {
    case "offered":
      return { label: "Oferta enviada", tone: "w" };
    case "declined":
    case "ask_day":
      return { label: "Respondendo", tone: "w" };
    case "changed":
      return { label: "Mudou o dia", tone: "p" };
    default:
      return { label: "Esperando", tone: "p" };
  }
}

/** Ofertas que esperam a resposta da cliente. */
export const isAwaiting = (offer: { stage: OfferStage } | null) => offerTag(offer).tone === "w";

export const tagClass = (tone: "w" | "p") =>
  `shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${tone === "w" ? "bg-wait-bg text-wait" : "bg-soft text-primary-text"}`;
