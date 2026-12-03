"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/Icon";
import { startTour } from "./Tour";

const noop = () => () => {};

/**
 * Reabre o tour (Ajustes > Este aparelho). Vem desabilitado no HTML do servidor e até a página hidratar: um toque
 * antes disso cairia num botão sem React e se perderia em silêncio (celular lento; e2e do CI).
 */
export function ReplayTourButton() {
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return (
    <button
      type="button"
      onClick={startTour}
      disabled={!hydrated}
      className="btn-glass inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-bold disabled:opacity-60"
    >
      <Icon name="map" size={18} />
      Rever o tour do app
    </button>
  );
}
