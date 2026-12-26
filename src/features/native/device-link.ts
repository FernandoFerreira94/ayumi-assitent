"use client";

import { unlinkSiri } from "@/features/siri/actions";
import { unlinkWidget } from "@/features/widget/actions";
import { siriPlugin } from "./siri";
import { widgetPlugin } from "./widget";
import type { WidgetPlugin } from "./widget-core";

async function unlinkDevice(plugin: () => WidgetPlugin | null, revoke: (token: string) => Promise<unknown>) {
  const p = plugin();
  if (!p) return;
  const { token } = await p.unlink();
  if (token) await revoke(token);
}

/**
 * Na saída da conta (widget e Siri): limpa o aparelho primeiro (para de mostrar e falar na hora, mesmo sem rede) e
 * depois revoga a chave no servidor. No máximo 2 s, nunca lança.
 */
export async function unlinkDeviceOnSignOut(): Promise<void> {
  const work = Promise.allSettled([unlinkDevice(widgetPlugin, unlinkWidget), unlinkDevice(siriPlugin, unlinkSiri)]);
  await Promise.race([work, new Promise<void>((r) => setTimeout(r, 2_000))]);
}
