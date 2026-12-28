"use client";

import { useEffect, useRef } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { FecharVidro } from "@/components/ui/AdaptiveSheet";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Botao, BotaoLink } from "@/components/ui/Botao";
import { briefBadge, type GroupBrief } from "@/features/reminders/center";
import { useGlass } from "@/features/glass/useGlass";
import { useIsWide } from "@/lib/use-media";

/** Quem tocou em Revisar mensagens volta para conectar sem ver o aviso de novo na mesma visita. */
const REVIEWED_KEY = "bubbly:whatsapp-msgs-reviewed";

export function reviewedThisVisit(): boolean {
  try {
    return sessionStorage.getItem(REVIEWED_KEY) === "1";
  } catch {
    return false;
  }
}

function markReviewed() {
  try {
    sessionStorage.setItem(REVIEWED_KEY, "1");
  } catch {
    // sem armazenamento: o aviso só aparece de novo, nada quebra
  }
}

const TITLE = "Antes de conectar, confira suas mensagens";
const TITLE_ID = "wa-warning-title";

/**
 * Aviso antes de conectar o WhatsApp: assim que conecta, as mensagens automáticas já saem para as clientes.
 * Celular: folha que sobe. Tablet/desktop: diálogo pequeno no meio da tela. Fechar (X, arrastar, Esc) não conecta.
 */
export function WhatsAppWarning({
  open,
  groups,
  onClose,
  onContinue,
}: {
  open: boolean;
  groups: GroupBrief[];
  onClose: () => void;
  onContinue: () => void;
}) {
  const wide = useIsWide();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, wide]);

  const on = groups.reduce((n, g) => n + g.on, 0);
  const total = groups.reduce((n, g) => n + g.total, 0);

  const glass = useGlass();
  const closeButton = glass ? (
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

  const body = (
    <>
      <div className="flex items-center gap-3.5 pr-10">
        <span className="relative shrink-0" aria-hidden="true">
          <IconTile name="chat" tint="green" size="lg" />
          <span className="absolute -right-2 -top-2 grid size-6 place-content-center rounded-full border-[3px] border-surface bg-wait-bg text-xs font-bold text-wait">
            !
          </span>
        </span>
        <h2 id={TITLE_ID} className="text-xl font-bold leading-tight">
          {TITLE}
        </h2>
      </div>
      <p className="font-semibold text-muted">
        Assim que o WhatsApp conectar, o Bubbly já começa a enviar estas mensagens aos seus clientes:
      </p>
      <div className="overflow-hidden rounded-[22px] border border-line bg-bg">
        <p className="flex justify-between border-b border-line px-4 py-3 text-sm font-bold text-muted">
          <span>Ligadas agora</span>
          <span>
            {on} de {total}
          </span>
        </p>
        <ul>
          {groups.map((g) => (
            <li key={g.title} className="flex items-center gap-3 border-t border-line px-4 py-2 first:border-t-0">
              <IconTile name={g.icon} tint={g.tint} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{g.title}</span>
                <span className="block text-[13px] font-semibold text-muted">
                  {g.edited ? "Seu texto" : "Texto do app"}
                </span>
              </span>
              <span
                className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold ${
                  g.on ? "bg-ok-bg text-ok" : "bg-soft text-muted"
                }`}
              >
                {briefBadge(g)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );

  const review = (
    <BotaoLink
      data-ajuda="revisar-mensagens"
      href="/ajustes/mensagens"
      onClick={markReviewed}
      className="btn-tint flex min-h-13 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 font-bold"
    >
      <Icon name="message" size={20} />
      Revisar mensagens
    </BotaoLink>
  );
  const proceed = (
    <Botao
      type="button"
      onClick={onContinue}
      className="btn-glass flex min-h-13 items-center justify-center whitespace-nowrap rounded-full px-5 font-bold"
    >
      Já revisei, conectar
    </Botao>
  );

  if (wide)
    return (
      <dialog
        ref={ref}
        aria-labelledby={TITLE_ID}
        className="notif-dialog"
        onClose={() => open && onClose()}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="notif-panel relative grid w-[min(92vw,500px)] gap-4 rounded-[30px] p-6 text-left">
          {closeButton}
          {body}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            {proceed}
            {review}
          </div>
        </div>
      </dialog>
    );

  return (
    <Drawer.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          aria-describedby={undefined}
          className="sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-[520px] flex-col rounded-t-3xl outline-none"
        >
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line" />
          <Drawer.Title className="sr-only">{TITLE}</Drawer.Title>
          {closeButton}
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-2 pt-4 *:shrink-0">
            {body}
          </div>
          {/* Botões fora da rolagem: as duas saídas ficam sempre à vista */}
          <div className="grid shrink-0 gap-2.5 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3">
            {review}
            {proceed}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
