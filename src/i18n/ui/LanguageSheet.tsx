"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Drawer } from "@/components/ui/Gaveta";
import { saveLocale } from "../actions";
import { ensureShown } from "../ensureShown";
import type { Locale } from "../locales";
import { LanguageList } from "./LanguageList";
import { TEXTOS } from "./textos";

/** Troca o idioma sem sair de Ajustes. */
export function LanguageSheet({
  open,
  onOpenChange,
  current,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: Locale;
}) {
  const side = useSheetSide();
  const [busy, setBusy] = useState(false);

  async function pick(locale: Locale) {
    if (locale === current) return onOpenChange(false);
    setBusy(true);
    const res = await saveLocale(locale).catch(() => null);
    setBusy(false);
    if (!res?.ok) return notify.error(res ? res.code : "NETWORK", () => void pick(locale));
    onOpenChange(false);
    notify.success(TEXTOS[locale].salvo);
    ensureShown(locale);
  }

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} direction={side}>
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
            <Drawer.Title className="pb-3 pt-2 text-center text-xl font-bold">{TEXTOS[current].linha}</Drawer.Title>
            <Drawer.Description className="sr-only">{TEXTOS[current].pergunta}</Drawer.Description>
            <LanguageList value={current} onChange={(l) => void pick(l)} disabled={busy} />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
