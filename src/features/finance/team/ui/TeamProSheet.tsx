"use client";

import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import type { TeamFinanceView, TeamPro } from "../core";
import { proName } from "./shared";
import { TeamDetails, TeamHero } from "./TeamPanel";

/** Folha da profissional no celular e no tablet em pé: o mesmo conteúdo do painel do desktop. */
export function TeamProSheet({
  view,
  pro,
  onClose,
}: {
  view: TeamFinanceView;
  pro: TeamPro | null;
  onClose: () => void;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} open={pro !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet sheet-solid z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Handle className="mb-3 md:hidden" />
          {pro ? (
            <div className={SHEET_SCROLL}>
              <Drawer.Title className="sr-only">{proName(pro)}</Drawer.Title>
              <Drawer.Description className="sr-only">Faturado da profissional no mês</Drawer.Description>
              <div className="grid grid-cols-1 gap-4 pb-2">
                <TeamHero view={view} pro={pro} />
                <TeamDetails view={view} pro={pro} />
              </div>
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
