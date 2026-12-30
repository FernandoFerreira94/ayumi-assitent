"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import type { WidgetPlugin } from "./widget-core";

const Bridge = registerPlugin<WidgetPlugin>("BubblyWidget");

/** null no navegador ou em app antigo sem o plugin (Android até a versão 3, iPhone 1.0). */
export function widgetPlugin(): WidgetPlugin | null {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("BubblyWidget") ? Bridge : null;
}
