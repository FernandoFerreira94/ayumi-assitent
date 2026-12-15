"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import { unlinkWidget } from "@/features/widget/actions";
import type { WidgetPlugin } from "./widget-core";

const Bridge = registerPlugin<WidgetPlugin>("BubblyWidget");

/** null fora do app Android da loja ou em app antigo sem o plugin. */
export function widgetPlugin(): WidgetPlugin | null {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return null;
  return Capacitor.isPluginAvailable("BubblyWidget") ? Bridge : null;
}

/**
 * Na saída da conta: limpa o aparelho primeiro (o widget some na hora, mesmo sem rede) e depois revoga a chave no
 * servidor. No máximo 2 s, nunca lança.
 */
export async function unlinkWidgetOnSignOut(): Promise<void> {
  const work = async () => {
    const p = widgetPlugin();
    if (!p) return;
    const { token } = await p.unlink();
    if (token) await unlinkWidget(token);
  };
  await Promise.race([work().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 2_000))]);
}
