"use client";

import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Mascot } from "@/components/brand/Mascot";
import { applyMascot } from "@/components/brand/applyMascot";
import { setBond, useBond } from "@/components/brand/bond-store";
import { MASCOTS, type MascotKind } from "@/components/brand/mascots";
import { useMascotKind } from "@/components/brand/useMascotKind";
import { BOND_DAYS, BOND_NAMES, bondLevel, speak } from "@/components/brand/voice";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/components/feedback/toast";
import { saveMascot, saveMascotFormal } from "./mascot-actions";
import { MascotChooser } from "./MascotChooser";
import { Icon } from "@/components/ui/Icon";
import { orOffline } from "@/lib/or-offline";

/** Meu perfil: o mascote com o lápis. Tocar abre a folha, e a escolha troca as cores do app inteiro na hora. */
export function MascotPicker({ size = 104 }: { size?: number }) {
  const side = useSheetSide();
  const current = useMascotKind();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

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
      <Drawer.Trigger disabled={pending} aria-label="Trocar mascote e cores" className="relative disabled:opacity-60">
        <Mascot size={size} mood="neutral" season={null} />
        <span
          aria-hidden="true"
          className="absolute -right-0.5 bottom-1 grid size-8 place-content-center rounded-full border-[3px] border-surface bg-primary text-on-primary"
        >
          <Icon name="pencil" size={14} />
        </span>
      </Drawer.Trigger>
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
            {/* Só quem tem voz própria tem intimidade */}
            {speak(current, 0, "agendou") === null ? null : <Bond />}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Nível de intimidade com o mascote e a opção de ele falar sem brincadeiras. */
function Bond() {
  const bond = useBond();
  const [saving, start] = useTransition();
  // O nível mostra os dias de verdade; "Mais formal" muda só o jeito de falar
  const level = bondLevel(bond.days, false);
  const left = level < 2 ? BOND_DAYS[level + 1] - bond.days : 0;

  function toggle(formal: boolean) {
    setBond({ days: bond.days, formal });
    start(async () => {
      const res = await orOffline(saveMascotFormal(formal));
      if (res.ok) return;
      setBond({ days: bond.days, formal: !formal });
      notify.error(res.code);
    });
  }

  return (
    <div className="mt-4 grid gap-2 px-1">
      <p className="text-sm font-semibold text-muted">
        <b className="text-base">{BOND_NAMES[level]}</b>
        {bond.formal || left ? (
          <span className="block">
            {bond.formal
              ? "Sempre no jeito de recém-chegado"
              : `${left === 1 ? "Falta 1 dia" : `Faltam ${left} dias`} de uso para ${BOND_NAMES[level + 1]}`}
          </span>
        ) : null}
      </p>
      <div className="flex min-h-11 items-center gap-3">
        <span className="grid flex-1">
          <b className="text-base">Mais formal</b>
          <span className="text-sm font-semibold text-muted">O mascote fala sem brincadeiras.</span>
        </span>
        <Switch checked={bond.formal} onChange={toggle} label="Mais formal" busy={saving} />
      </div>
    </div>
  );
}
