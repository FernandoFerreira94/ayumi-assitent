"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import { notify } from "@/components/feedback/toast";

export type LockStatus = {
  /** O celular tem senha. */
  available: boolean;
  /** Face ID, Touch ID, Android ou só senha. */
  kind: "face" | "touch" | "generic";
  open: boolean;
  actions: boolean;
};

export type LockPlugin = {
  status(): Promise<LockStatus>;
  /** O nativo confirma a pessoa antes de gravar. ok=false: não confirmou, nada mudou. */
  setOptions(o: { open: boolean; actions: boolean }): Promise<{ ok: boolean }>;
  /** Com `actions` desligado o nativo responde ok=true sem perguntar. */
  confirm(o: { reason: string }): Promise<{ ok: boolean }>;
  reset(): Promise<void>;
};

const Bridge = registerPlugin<LockPlugin>("BubblyLock");

/** null fora do app da loja ou em app sem o plugin. */
export function lockPlugin(): LockPlugin | null {
  if (!Capacitor.isNativePlatform()) return null;
  return Capacitor.isPluginAvailable("BubblyLock") ? Bridge : null;
}

export function notifyConfirmFailed() {
  notify.problem("Não deu para confirmar", "Tente de novo.");
}

/** Rótulo do botão que liga o bloqueio, pelo que o aparelho tem. */
export function lockButtonLabel(kind: LockStatus["kind"]): string {
  if (kind === "face") return "Ativar Face ID";
  if (kind === "touch") return "Ativar Touch ID";
  return Capacitor.getPlatform?.() === "android" ? "Ativar digital" : "Ativar bloqueio";
}

/** Quem muda as opções do bloqueio avisa o menu e o Ajustes, para a pendência sumir na hora. */
export const LOCK_CHANGED = "bubbly:lock-changed";
export const emitLockChanged = () => window.dispatchEvent(new Event(LOCK_CHANGED));

let asking = false;

/**
 * Chame antes de uma ação sensível; só siga se vier true. Sem o plugin libera direto. Com um pedido já aberto
 * devolve false, para o toque duplo não repetir a ação.
 */
export async function confirmIdentity(reason: string): Promise<boolean> {
  const p = lockPlugin();
  if (!p) return true;
  if (asking) return false;
  asking = true;
  try {
    return (await p.confirm({ reason })).ok;
  } catch {
    notifyConfirmFailed();
    return false;
  } finally {
    asking = false;
  }
}

/** Desliga o bloqueio deste aparelho (a conta saiu ou foi excluída). No máximo 2 s, nunca lança. */
export async function resetLock(): Promise<void> {
  const work = async () => lockPlugin()?.reset();
  await Promise.race([work().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 2_000))]);
}
