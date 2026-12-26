"use client";

import type { ReactNode } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";

/** Folha das telas do fechamento: embaixo no celular, painel à direita no tablet/desktop (prancha 1b e 4a). */
export function PayrollSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet sheet-solid z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Handle className="mb-3 md:hidden" />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="text-xl font-bold md:pr-10">{title}</Drawer.Title>
            <Drawer.Description className="mb-3 text-sm font-semibold text-muted">{description}</Drawer.Description>
            {children}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Campo de texto das folhas: fonte de 16 px (o iPhone não dá zoom) e alvo de 48 px. */
export const FIELD =
  "min-h-12 w-full rounded-2xl border-[1.5px] border-line bg-surface px-4 text-base font-semibold text-fg outline-none focus:border-primary aria-invalid:border-fail";

export const LABEL = "grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted";
