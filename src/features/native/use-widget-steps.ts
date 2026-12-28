"use client";

import { useSyncExternalStore } from "react";
import { detectPlatform } from "@/features/install/platform";
import { widgetPlugin } from "./widget";
import { widgetSteps } from "./widget-hint";

const noop = () => () => {};

/** Como pôr o widget "Próximo horário" na tela deste aparelho; null se o app aberto não tem o widget. */
export function useWidgetSteps(): readonly [string, string, string] | null {
  return useSyncExternalStore(
    noop,
    () => (widgetPlugin() ? widgetSteps(detectPlatform(navigator.userAgent, navigator.maxTouchPoints)) : null),
    () => null,
  );
}
