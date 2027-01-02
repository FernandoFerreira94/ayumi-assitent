"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";

/**
 * "Como funciona?" da entrada: a tela fica só com título e ação, e a explicação mora nesta folha (mesma moldura do
 * `InstallSheet`). O título da folha é o da tela, para o leitor de tela saber de que passo se fala.
 */
export function HowSheet({ title, children }: { title: string; children: ReactNode }) {
  const t = useTranslations("entrada");
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side}>
      <Drawer.Trigger className="pal-como">
        {t("como.botao")}
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet sheet-solid z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-3 pt-2 text-center text-xl font-bold">{title}</Drawer.Title>
            <Drawer.Description className="sr-only">{t("como.descricao")}</Drawer.Description>
            <div className="grid gap-3 text-[15px] font-semibold leading-snug text-muted">{children}</div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
