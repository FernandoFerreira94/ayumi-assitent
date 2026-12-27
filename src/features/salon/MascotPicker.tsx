"use client";

import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Mascot } from "@/components/brand/Mascot";
import { applyMascot } from "@/components/brand/applyMascot";
import { setBond } from "@/components/brand/bond-store";
import { MASCOTS, type MascotKind } from "@/components/brand/mascots";
import { useMascotKind } from "@/components/brand/useMascotKind";
import { notify } from "@/components/feedback/toast";
import { saveMascot } from "./mascot-actions";
import { MascotChooser } from "./MascotChooser";
import { TileTitle } from "@/components/ui/Icon";
import { orOffline } from "@/lib/or-offline";

/** Meu perfil: escolher o mascote, que troca as cores do app inteiro na hora. Bolha em destaque e o resto por categoria. */
export function MascotPicker() {
  const side = useSheetSide();
  const current = useMascotKind();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const info = MASCOTS.find((m) => m.id === current) ?? MASCOTS[0];

  function pick(kind: MascotKind) {
    if (kind === current) return setOpen(false);
    const before = current;
    applyMascot(kind);
    setOpen(false);
    start(async () => {
      const res = await orOffline(saveMascot(kind));
      if (res.ok) {
        setBond(res.data);
        notify.success(`Agora com ${MASCOTS.find((m) => m.id === kind)?.name}`);
      } else {
        applyMascot(before);
        notify.error(res.code);
      }
    });
  }

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={setOpen}>
      <section aria-label="Mascote e cores" className="glass grid gap-3 rounded-[1.75rem] p-5">
        <TileTitle as="h2" icon="sparkles" tint="lavender">
          Mascote e cores
        </TileTitle>
        <Drawer.Trigger
          disabled={pending}
          className="flex min-h-16 items-center gap-3 rounded-3xl bg-soft px-3 py-2 text-left disabled:opacity-60"
        >
          <Mascot size={52} mood="neutral" season={null} />
          <span className="grid flex-1">
            <b className="text-base">{info.name}</b>
            <span className="text-sm font-semibold text-muted">{info.tag}</span>
          </span>
          <span className="text-sm font-bold text-primary-text">{pending ? "Salvando…" : "Trocar"}</span>
        </Drawer.Trigger>
      </section>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet z-50",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pb-1 text-xl font-bold">Mascote e cores</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              O app inteiro troca de cor junto. Só você vê a sua escolha.
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            {/* key: a aba inicial segue o mascote atual a cada vez que abre */}
            <MascotChooser key={open ? current : "closed"} current={current} onPick={pick} />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
