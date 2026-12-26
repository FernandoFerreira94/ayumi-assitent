"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import type { WidgetPlugin } from "./widget-core";

const Bridge = registerPlugin<WidgetPlugin>("BubblyWidget");

/** null fora do app Android da loja ou em app antigo sem o plugin. */
export function widgetPlugin(): WidgetPlugin | null {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return null;
  return Capacitor.isPluginAvailable("BubblyWidget") ? Bridge : null;
}
