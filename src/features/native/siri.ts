"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import type { WidgetPlugin } from "./widget-core";

/** Mesmo contrato do plugin do widget: status, link e unlink. */
const Bridge = registerPlugin<WidgetPlugin>("BubblySiri");

/** null fora do app do iPhone ou em app antigo sem o plugin (1.0). */
export function siriPlugin(): WidgetPlugin | null {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") return null;
  return Capacitor.isPluginAvailable("BubblySiri") ? Bridge : null;
}
