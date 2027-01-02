"use client";

import { useTranslations } from "next-intl";

import { useState, useSyncExternalStore } from "react";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { IconTile } from "@/components/ui/Icon";
import { emitLockChanged, lockButtonLabel, lockPlugin, notifyConfirmFailed } from "./lock";
import { useLockStatus } from "./use-lock-status";

export const LOCK_INVITE_KEY = "bubbly:lock-invite";

// Sem armazenamento (modo privado), conta como já visto: melhor não perguntar do que perguntar toda vez
const seenBefore = () => {
  try {
    return localStorage.getItem(LOCK_INVITE_KEY) !== null;
  } catch {
    return true;
  }
};

const remember = () => {
  try {
    localStorage.setItem(LOCK_INVITE_KEY, "1");
  } catch {}
};

const noop = () => () => {};

/** Contas que já existiam: pergunta uma vez por aparelho se quer ligar o bloqueio. Só no app da loja. */
export function LockInvite() {
  const t = useTranslations("ui");
  const side = useSheetSide();
  const status = useLockStatus();
  const seen = useSyncExternalStore(noop, seenBefore, () => true);
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = !seen && !closed && !!status?.available && !status.open && !status.actions;

  function close() {
    remember();
    setClosed(true);
  }

  async function enable() {
    const plugin = lockPlugin();
    if (!plugin) return;
    setBusy(true);
    try {
      const { ok } = await plugin.setOptions({ open: true, actions: true });
      if (ok) {
        close();
        emitLockChanged();
      }
    } catch {
      notifyConfirmFailed();
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <Drawer.Root direction={side} open onOpenChange={(next) => !next && close()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <div className="grid justify-items-center gap-2 pt-2 text-center">
              <IconTile name="lock" tint="lavender" size="lg" />
              <Drawer.Title className="text-xl font-bold">{t("app.protegerTitulo")}</Drawer.Title>
              <Drawer.Description className="text-balance text-sm font-semibold text-muted">
                {t("app.protegerTexto")}
              </Drawer.Description>
            </div>
            <div className="grid gap-2 pt-4">
              <Botao type="button" disabled={busy} onClick={() => void enable()} className="btn-primary min-h-13 w-full rounded-2xl font-bold">
                {lockButtonLabel(status.kind)}
              </Botao>
              <button type="button" onClick={close} className="min-h-11 rounded-full text-sm font-bold text-primary-text">
                {t("app.agoraNao")}
              </button>
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
