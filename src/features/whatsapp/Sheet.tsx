"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { FecharVidro } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { useGlass } from "@/features/glass/useGlass";
import { useIsWide } from "@/lib/use-media";

/** Folha no celular, diálogo pequeno no tablet/computador (mesmo padrão de `WhatsAppWarning`). */
export function Sheet({
  open,
  title,
  onClose,
  children,
  actions,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  const wide = useIsWide();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, wide]);

  const glass = useGlass();
  const close = glass ? (
    <FecharVidro onClose={onClose} className="absolute! right-3.5 top-3.5" />
  ) : (
    <button
      type="button"
      aria-label="Fechar"
      onClick={onClose}
      className="absolute right-3.5 top-3.5 grid size-11 place-content-center rounded-full bg-soft text-muted"
    >
      <Icon name="close" size={20} />
    </button>
  );
  const heading = (
    <h2 id={titleId} className="pr-12 text-xl font-bold leading-tight">
      {title}
    </h2>
  );

  if (wide)
    return (
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        className="notif-dialog"
        onClose={() => open && onClose()}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="notif-panel relative grid w-[min(92vw,500px)] gap-4 rounded-[30px] p-6 text-left">
          {close}
          {heading}
          {children}
          <div className="grid gap-2.5 pt-1">{actions}</div>
        </div>
      </dialog>
    );

  return (
    <Drawer.Root open={open} onOpenChange={(v) => !v && onClose()} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          aria-describedby={undefined}
          className="sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-[520px] flex-col rounded-t-3xl outline-none"
        >
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line" />
          {close}
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-2 pt-4 *:shrink-0">
            {/* O próprio título visível nomeia a folha: um título só para quem usa leitor de tela */}
            <Drawer.Title asChild>{heading}</Drawer.Title>
            {children}
          </div>
          <div className="grid shrink-0 gap-2.5 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3">{actions}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
