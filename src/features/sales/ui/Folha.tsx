"use client";

import type { ReactNode } from "react";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Drawer } from "@/components/ui/Gaveta";

export const TINTA =
  "btn-tint inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-bold disabled:opacity-60";
export const VIDRO =
  "btn-glass inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-bold text-primary-text disabled:opacity-60";
export const TEXTO = "min-h-11 px-4 text-base font-bold text-primary-text disabled:opacity-60";

/** Folha da venda: título fixo, miolo que rola e pé sempre à vista. */
export function Folha({
  open,
  onClose,
  titulo,
  sub,
  children,
  pe,
}: {
  open: boolean;
  onClose: () => void;
  titulo: string;
  sub: string;
  children: ReactNode;
  pe?: ReactNode;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={(o) => !o && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 pr-16 md:px-0">
            <Drawer.Title className="text-xl font-bold">{titulo}</Drawer.Title>
            <Drawer.Description className="pb-2 text-sm font-semibold text-muted">{sub}</Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>{children}</div>
          {pe ? (
            <div className="flex-none border-t border-line px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 md:px-0 md:pb-0">
              {pe}
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
