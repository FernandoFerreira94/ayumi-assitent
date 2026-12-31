"use client";

import { clearOfflineCopy } from "@/features/offline/copy";
import { unlinkSiri } from "@/features/siri/actions";
import { unlinkWidget } from "@/features/widget/actions";
import { siriPlugin } from "./siri";
import { widgetPlugin } from "./widget";
import { setLeaving, type WidgetPlugin } from "./widget-core";

async function unlinkDevice(plugin: () => WidgetPlugin | null, revoke: (token: string) => Promise<unknown>) {
  const p = plugin();
  if (!p) return;
  const { token } = await p.unlink();
  if (token) await revoke(token);
}

/**
 * Na saída da conta (widget, Siri e cópia da agenda sem internet): limpa o aparelho primeiro (para de mostrar e falar na hora, mesmo sem rede) e
 * depois revoga a chave no servidor. No máximo 2 s, nunca lança.
 *
 * Trava as sincronias até a página recarregar. Quem continua na mesma página (a saída falhou, ou a conta foi
 * excluída sem recarregar) chama `setLeaving(false)`.
 */
export async function unlinkDeviceOnSignOut(): Promise<void> {
  setLeaving(true);
  clearOfflineCopy();
  const work = Promise.allSettled([unlinkDevice(widgetPlugin, unlinkWidget), unlinkDevice(siriPlugin, unlinkSiri)]);
  await Promise.race([work, new Promise<void>((r) => setTimeout(r, 2_000))]);
}
