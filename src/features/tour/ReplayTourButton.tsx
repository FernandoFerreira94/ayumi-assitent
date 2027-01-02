"use client";

import { useSyncExternalStore } from "react";
import { RowContent } from "@/features/settings/SettingsList";
import { resetPageTours } from "./actions";
import { forgetClosedPageTours } from "./PageTour";
import { startTour } from "./Tour";
import { useTranslations } from "next-intl";

const noop = () => () => {};

/** Os tours das páginas também voltam; o do app abre na hora, sem esperar o banco. */
function replay() {
  forgetClosedPageTours();
  void resetPageTours();
  startTour();
}

/**
 * Reabre o tour (Ajustes > Este aparelho). Vem desabilitado no HTML do servidor e até a página hidratar: um toque
 * antes disso cairia num botão sem React e se perderia em silêncio (celular lento; e2e do CI).
 */
export function ReplayTourButton() {
  const t = useTranslations("ajustes");
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return (
    <button type="button" onClick={replay} disabled={!hydrated} aria-label={t("aparelho.tour")} className="linha-solta disabled:opacity-60">
      <RowContent grande icon="map" tint="orange" title={t("aparelho.tour")} status={t("aparelho.tourDica")} />
    </button>
  );
}
