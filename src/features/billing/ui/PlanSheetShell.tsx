"use client";

import type { ReactNode, Ref } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";

/** Folha das ações de Plano (celular: sobe de baixo; tablet e desktop: painel à direita). `busy` impede fechar no meio. */
export function PlanSheetShell({
  open,
  onOpenChange,
  title,
  description,
  busy = false,
  titleRef,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  busy?: boolean;
  /** Para levar o foco ao título quando a folha troca de etapa. */
  titleRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root
      direction={side}
      open={open}
      repositionInputs={false}
      dismissible={!busy}
      onOpenChange={(v) => !busy && onOpenChange(v)}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="pr-12 text-xl font-bold outline-none">
              {title}
            </Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">{description}</Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Rodinha de espera, no mesmo estilo dos botões ocupados do app. */
export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`spin ${className}`} aria-hidden="true" />;
}
