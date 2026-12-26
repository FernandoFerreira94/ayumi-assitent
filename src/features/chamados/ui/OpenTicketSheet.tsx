"use client";

import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { SHEET_SCROLL, sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { SUPPORT_MAX_LEN } from "@/features/support/rules";
import { openTicketAction } from "../actions";

/** Folha de um campo só para abrir um chamado. */
export function OpenTicketSheet({
  open,
  initialText,
  onClose,
}: {
  open: boolean;
  initialText: string;
  /** `number` = chamado criado; sem ele, a pessoa só fechou a folha. */
  onClose: (number?: number) => void;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} open={open} onOpenChange={(o) => !o && onClose()} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[88dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-50 flex flex-col")}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pr-12 text-xl font-bold">Abrir chamado</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
              A resposta aparece aqui. Com os avisos ligados, chega também no seu celular.
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            <TicketForm initialText={initialText} onOpened={onClose} />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Separado da folha para o texto começar do zero a cada abertura. */
function TicketForm({ initialText, onOpened }: { initialText: string; onOpened: (number: number) => void }) {
  const [text, setText] = useState(initialText);
  const [pending, start] = useTransition();

  function submit() {
    const body = text.trim();
    if (!body) return;
    start(async () => {
      const res = await openTicketAction(body).catch(() => null);
      if (!res?.ok) {
        // Limite do dia e texto inválido não se resolvem tentando de novo
        const code = res ? res.code : "NETWORK";
        notify.error(code, code === "NETWORK" || code === "UNKNOWN" ? submit : undefined);
        return;
      }
      notify.success(`Chamado #${res.data.number} aberto`, "A resposta aparece aqui.");
      onOpened(res.data.number);
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="grid gap-3"
    >
      <label className="grid gap-1.5 text-sm font-bold">
        Conte o que aconteceu ou o que você precisa
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={SUPPORT_MAX_LEN}
          rows={5}
          required
          autoFocus
          className="w-full resize-none rounded-2xl border border-line bg-bg px-3 py-2.5 text-base font-semibold"
        />
      </label>
      <Botao type="submit" disabled={pending || !text.trim()} className="btn-tint min-h-12 rounded-2xl px-4 font-bold disabled:opacity-60">
        {pending ? "Enviando…" : "Enviar chamado"}
      </Botao>
    </form>
  );
}
