"use client";

import { useState, useTransition } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Mascot } from "@/components/brand/Mascot";
import { applyMascot } from "@/components/brand/applyMascot";
import { MASCOT_GROUPS, MASCOTS, type MascotKind } from "@/components/brand/mascots";
import { useMascotKind } from "@/components/brand/useMascotKind";
import { notify } from "@/components/feedback/toast";
import { saveMascot } from "./mascot-actions";

type Group = (typeof MASCOT_GROUPS)[number]["id"];
const DEFAULT = MASCOTS[0];

/** Meu perfil: escolher o mascote, que troca as cores do app inteiro na hora. Bolha em destaque e o resto por categoria. */
export function MascotPicker() {
  const side = useSheetSide();
  const current = useMascotKind();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const info = MASCOTS.find((m) => m.id === current) ?? DEFAULT;
  // Abre na categoria do mascote atual (Bolha: a primeira)
  const [tab, setTab] = useState<Group>(info.group === "padrao" ? "masculino" : info.group);
  const shown = MASCOTS.filter((m) => m.group === tab);

  function onOpenChange(next: boolean) {
    if (next) setTab(info.group === "padrao" ? "masculino" : info.group);
    setOpen(next);
  }

  function pick(kind: MascotKind) {
    if (kind === current) return setOpen(false);
    const before = current;
    applyMascot(kind);
    setOpen(false);
    start(async () => {
      const res = await saveMascot(kind);
      if (res.ok) notify.success(`Agora com ${MASCOTS.find((m) => m.id === kind)?.name}`);
      else {
        applyMascot(before);
        notify.error(res.code);
      }
    });
  }

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={onOpenChange}>
      <section aria-label="Mascote e cores" className="glass grid gap-3 rounded-[1.75rem] p-5">
        <h2 className="font-bold">Mascote e cores</h2>
        <Drawer.Trigger
          disabled={pending}
          className="flex min-h-16 items-center gap-3 rounded-3xl bg-soft px-3 py-2 text-left disabled:opacity-60"
        >
          <Mascot size={52} mood="happy" season={null} />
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
            <MascotOption m={DEFAULT} current={current} onPick={pick} wide />
            <div role="tablist" aria-label="Categoria" className="glass mt-4 grid grid-cols-3 gap-1 rounded-full p-1">
              {MASCOT_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="tab"
                  id={`mascot-tab-${g.id}`}
                  aria-selected={tab === g.id}
                  aria-controls="mascot-panel"
                  onClick={() => setTab(g.id)}
                  className={`min-h-11 rounded-full px-2 text-sm font-bold transition-colors duration-200 ${
                    tab === g.id ? "bg-primary text-on-primary shadow-sm" : "text-muted"
                  }`}
                >
                  {g.name}
                </button>
              ))}
            </div>
            <ul
              id="mascot-panel"
              role="tabpanel"
              aria-labelledby={`mascot-tab-${tab}`}
              className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4"
            >
              {shown.map((m) => (
                <li key={m.id}>
                  <MascotOption m={m} current={current} onPick={pick} />
                </li>
              ))}
            </ul>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function MascotOption({
  m,
  current,
  onPick,
  wide = false,
}: {
  m: (typeof MASCOTS)[number];
  current: MascotKind;
  onPick: (kind: MascotKind) => void;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(m.id)}
      aria-pressed={m.id === current}
      className={`w-full rounded-3xl border-2 border-transparent px-1 py-2 aria-pressed:border-primary aria-pressed:bg-soft ${
        wide ? "flex items-center gap-3 px-3 text-left" : "grid justify-items-center gap-1"
      }`}
    >
      {/* data-mascot só na prévia: cada um aparece com as próprias cores */}
      <span data-mascot={m.id}>
        <Mascot kind={m.id} size={wide ? 52 : 60} season={null} />
      </span>
      {wide ? (
        <span className="grid">
          <b className="text-base">{m.name}</b>
          <span className="text-sm font-semibold text-muted">Padrão do Bubbly · {m.tag.split(", ")[0]}</span>
        </span>
      ) : (
        <span className="flex items-center gap-1 text-xs font-bold">
          <i aria-hidden="true" className="size-2.5 rounded-full" style={{ background: m.primary }} />
          {m.name}
        </span>
      )}
    </button>
  );
}
