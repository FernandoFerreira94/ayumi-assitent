"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { MarkRead, SupportThread } from "@/features/support/ui/SupportThread";
import { confirmTicketAction, markTicketReadAction, writeTicketAction } from "../actions";
import type { TicketDetail } from "../core";
import { canReopen, STATUS_LABEL } from "../rules";

export const WAITING_HINT = "Falta uma resposta sua para a gente seguir.";
export const CHECK_HINT = "Conta pra gente se deu certo";

/** Conversa de um chamado (folha no celular, painel à direita no desktop). Abre pelo ?chamado=. */
export function TicketSheet({
  ticket,
  onClose,
  onOpenNew,
}: {
  ticket: TicketDetail | null;
  onClose: () => void;
  onOpenNew: () => void;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} open={Boolean(ticket)} onOpenChange={(open) => !open && onClose()} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto h-[88dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-50 flex flex-col")}
        >
          <SidePanelClose />
          {ticket ? <TicketBody key={ticket.number} ticket={ticket} onOpenNew={onOpenNew} /> : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function TicketBody({ ticket, onOpenNew }: { ticket: TicketDetail; onOpenNew: () => void }) {
  const router = useRouter();
  const { number } = ticket;
  const [needsHelp, setNeedsHelp] = useState(false);
  const [confirming, start] = useTransition();
  const send = useCallback((body: string) => writeTicketAction(number, body), [number]);
  const seen = useCallback(() => markTicketReadAction(number), [number]);

  const resolved = ticket.status === "resolved";
  /** Concluído que ainda reabre, ou resposta que perguntou se deu certo (só aí existe o "Deu certo"). */
  const asking = ticket.checking || (resolved && !ticket.confirmedAt && canReopen(ticket, new Date()));
  const writable = asking ? needsHelp : !resolved;

  function confirm() {
    start(async () => {
      const res = await confirmTicketAction(number).catch(() => null);
      if (!res?.ok) {
        notify.error(res ? res.code : "NETWORK", confirm);
        return;
      }
      notify.success("Que bom que deu certo!");
      router.refresh();
    });
  }

  return (
    <>
      {ticket.unread > 0 ? <MarkRead run={seen} /> : null}
      <div className="px-5 pb-3 md:px-0">
        <Drawer.Title className="pr-12 text-xl font-bold leading-tight">{ticket.title}</Drawer.Title>
        <Drawer.Description className="text-sm font-semibold text-muted">
          Chamado #{number} · {STATUS_LABEL[ticket.status]}
        </Drawer.Description>
        {ticket.status === "waiting" && !ticket.checking ? <p className="pt-1 text-sm font-bold text-wait">{WAITING_HINT}</p> : null}
      </div>
      {ticket.note ? (
        // Rola quando a nota é longa (por isso o foco pelo teclado); a conversa continua à vista
        <section
          aria-labelledby="nota-conclusao"
          tabIndex={0}
          className="mx-3 mb-3 max-h-[30dvh] shrink-0 overflow-y-auto rounded-2xl bg-ok-bg px-4 py-3 md:mx-0"
        >
          <h3 id="nota-conclusao" className="font-bold text-ok">
            Chamado concluído
          </h3>
          <p className="whitespace-pre-wrap break-words text-base">{ticket.note}</p>
        </section>
      ) : null}
      <SupportThread
        me="customer"
        label={`Mensagem no chamado #${number}`}
        send={writable ? send : undefined}
        autoFocus={needsHelp}
        empty="Sem mensagens."
        messages={ticket.messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() }))}
        className={`mx-3 flex-1 md:mx-0 ${writable ? "mb-[max(env(safe-area-inset-bottom),12px)]" : "mb-3"}`}
      />
      {writable ? null : (
        <div className="grid shrink-0 grid-cols-2 gap-2 px-3 pb-[max(env(safe-area-inset-bottom),12px)] md:px-0">
          {asking ? (
            <>
              {ticket.checking ? (
                <Botao type="button" onClick={confirm} disabled={confirming} className="btn-tint min-h-12 rounded-2xl px-3 font-bold disabled:opacity-60">
                  Deu certo
                </Botao>
              ) : null}
              <Botao
                type="button"
                onClick={() => setNeedsHelp(true)}
                className={`btn-glass min-h-12 rounded-2xl px-3 font-bold ${ticket.checking ? "" : "col-span-2"}`}
              >
                Ainda preciso de ajuda
              </Botao>
            </>
          ) : (
            <Botao type="button" onClick={onOpenNew} className="btn-tint col-span-2 min-h-12 rounded-2xl px-4 font-bold">
              Abrir chamado
            </Botao>
          )}
        </div>
      )}
    </>
  );
}
