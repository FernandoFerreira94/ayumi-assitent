"use client";

import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import type { WalletSettings } from "@/features/wallet/core";
import { WalletSettingsForm, type WalletPart } from "@/features/wallet/WalletSettingsForm";

/** Folha com os campos de um assunto de Pagamentos (linhas das regras e alerta de Pix sem chave). */
export function WalletSheet({
  settings,
  open,
  onClose,
}: {
  settings: WalletSettings;
  /** null = fechada */
  open: { title: string; parts: readonly WalletPart[] } | null;
  onClose: () => void;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root open={!!open} onOpenChange={(o) => !o && onClose()} direction={side} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(90dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          {open ? (
            <div className={SHEET_SCROLL}>
              <Drawer.Title className="sr-only">{open.title}</Drawer.Title>
              <Drawer.Description className="sr-only">Vale para os próximos agendamentos.</Drawer.Description>
              <WalletSettingsForm settings={settings} only={open.parts} onSaved={onClose} />
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
