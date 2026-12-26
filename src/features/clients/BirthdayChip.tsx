"use client";

import { useEffect, useRef, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { ChatGlyph, ChatSheet } from "@/features/messaging/ChatSheet";
import type { BirthdayItem } from "./birthday-data";
import { grantBirthdayGift } from "./birthday-actions";
import { firstName } from "./birthday-text";

/** "Ana, Bia" ou "Ana, Bia e mais 2" */
function namesLine(names: string[]): string {
  const shown = names.slice(0, 2).join(", ");
  return names.length > 2 ? `${shown} e mais ${names.length - 2}` : shown;
}

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/**
 * Chip de vidro do Painel: só aparece quando alguém faz aniversário hoje. O toque abre a folha com hoje e os
 * próximos dias; "Parabéns" abre a conversa com o texto pronto (a dona revisa e envia, nada sai sozinho).
 */
export function BirthdayChip({ items, today }: { items: BirthdayItem[]; today: string }) {
  const [open, setOpen] = useState(false);
  const side = useSheetSide();
  const wide = side === "right";
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Tablet e desktop: a lista é um diálogo central e a conversa abre depois dele (um <dialog> modal deixaria a folha inerte)
  const [chatItem, setChatItem] = useState<BirthdayItem | null>(null);
  useCloseOnHide(dialogRef);
  useEffect(() => {
    const el = dialogRef.current;
    if (!el || !wide) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open, wide]);
  const todays = items.filter((i) => i.date === today);
  if (!todays.length) return null;
  const later = items.filter((i) => i.date !== today);

  const row = (i: BirthdayItem, showDate: boolean) => (
    <li key={`${i.id}-${i.date}`} className="flex items-center gap-2 py-2.5">
      <p className="min-w-0 flex-1">
        <span className="block truncate font-bold">{i.name}</span>
        {i.gift ? (
          <span className="block text-xs font-semibold text-muted">Desconto de {i.gift.pct}% autorizado por você</span>
        ) : null}
        {showDate ? <span className="block text-xs font-semibold text-muted">{dayMonth(i.date)}</span> : null}
      </p>
      {i.congrats && wide ? (
        <Botao
          type="button"
          onClick={() => {
            if (i.gift) void grantBirthdayGift(i.id).catch(() => {});
            setOpen(false);
            setChatItem(i);
          }}
          aria-label={`Mandar parabéns para ${firstName(i.name)}`}
          className="btn-tint inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold"
        >
          <ChatGlyph />
          Parabéns
        </Botao>
      ) : i.congrats ? (
        <ChatSheet
          clientId={i.id}
          clientName={i.name}
          phone={i.phone}
          nested
          initialText={i.congrats}
          onOpenChange={(o) => {
            // Abrir o Parabéns autoriza o presente do ano (a ação só faz algo com a oferta ligada)
            if (o && i.gift) void grantBirthdayGift(i.id).catch(() => {});
          }}
          triggerLabel={`Mandar parabéns para ${firstName(i.name)}`}
          triggerClassName="btn-tint inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold"
        >
          <ChatGlyph />
          Parabéns
        </ChatSheet>
      ) : (
        <span className="text-xs font-semibold text-muted">Sem WhatsApp</span>
      )}
    </li>
  );

  const lists = (
    <>
      <h3 className="pt-1 text-xs font-bold uppercase tracking-wide text-muted">Hoje</h3>
      <ul className="divide-y divide-line">{todays.map((i) => row(i, false))}</ul>
      {later.length ? (
        <>
          <h3 className="pt-3 text-xs font-bold uppercase tracking-wide text-muted">Próximos dias</h3>
          <ul className="divide-y divide-line">{later.map((i) => row(i, true))}</ul>
        </>
      ) : null}
    </>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="glass mb-3 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full px-4 text-sm font-bold active:scale-[0.99]"
      >
        <span aria-hidden="true">🎂</span>
        <span className="truncate">Hoje: {namesLine(todays.map((t) => firstName(t.name)))}</span>
      </button>
      {wide ? (
        <>
          <dialog
            ref={dialogRef}
            aria-labelledby="aniv-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
            onClose={() => setOpen(false)}
            className="notif-dialog"
          >
            <div className="notif-panel grid max-h-[80dvh] w-[min(92vw,400px)] gap-1 overflow-y-auto rounded-[28px] p-6">
              <h2 id="aniv-title" className="text-xl font-bold">
                Aniversários
              </h2>
              <p className="pb-2 text-sm font-semibold text-muted">Hoje e nos próximos dias. Você revisa o texto antes de enviar.</p>
              {lists}
            </div>
          </dialog>
          {chatItem?.congrats ? (
            <ChatSheet
              key={chatItem.id}
              clientId={chatItem.id}
              clientName={chatItem.name}
              phone={chatItem.phone}
              initialText={chatItem.congrats}
              open
              onOpenChange={(o) => {
                if (!o) setChatItem(null);
              }}
            />
          ) : null}
        </>
      ) : (
        <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={setOpen}>
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
            <Drawer.Content
              className={sheetClass(
                side,
                "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] overflow-y-auto rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
                "sheet z-50",
              )}
            >
              <SidePanelClose />
              <Drawer.Title className="pb-1 text-xl font-bold">Aniversários</Drawer.Title>
              <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                Hoje e nos próximos dias. Você revisa o texto antes de enviar.
              </Drawer.Description>
              {lists}
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      )}
    </>
  );
}
