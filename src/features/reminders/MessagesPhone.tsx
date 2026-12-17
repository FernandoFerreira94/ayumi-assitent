"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import type { MessageKey, MessageSettings } from "./core";
import { BubbleText } from "./BubbleText";
import { phoneConversation, type MessageDraft } from "./preview";
import type { SalonMessageOpts } from "./text";

/**
 * Desktop: celular ao lado do editor com a conversa no WhatsApp do jeito que a cliente recebe.
 * O balão da mensagem aberta muda enquanto a pessoa digita e fica marcado; os outros usam o texto salvo.
 */
export function MessagesPhone({
  selected,
  s,
  salon,
  salonName,
  draft,
  locked,
  confirmControl,
}: {
  selected: MessageKey | null;
  s: MessageSettings;
  salon: SalonMessageOpts;
  salonName: string;
  draft: MessageDraft | null;
  locked: string | null;
  confirmControl: React.ReactNode;
}) {
  const items = phoneConversation(selected, s, salon, draft);
  const scroller = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);

  // Trocou de mensagem: a conversa rola só por dentro do celular até o balão marcado (a página não pula)
  useEffect(() => {
    const box = scroller.current;
    const el = current.current;
    if (!box || !el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: Math.max(0, el.offsetTop - box.offsetTop - 48), behavior: reduce ? "auto" : "smooth" });
  }, [selected]);

  return (
    <aside aria-label="Como o cliente vê" className="sticky top-6 grid min-w-0 gap-3">
      <p className="px-1 text-xs font-bold uppercase tracking-wide text-muted">Como o cliente vê · ao vivo</p>
      <div className="rounded-[2.5rem] bg-primary/15 p-2.5 shadow-[0_24px_50px_-24px_rgba(109,74,255,0.55)]">
        <div className="flex max-h-[calc(100dvh-15rem)] min-h-[28rem] flex-col overflow-hidden rounded-[2rem] bg-chat-bg">
          <div className="flex items-center gap-2.5 bg-surface px-4 py-3">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-content-center rounded-full bg-soft text-sm font-bold text-primary-text"
            >
              {(salonName.trim()[0] ?? "B").toUpperCase()}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-bold">{salonName.trim() || "Seu estabelecimento"}</span>
              <span className="block text-[11px] font-semibold text-muted">WhatsApp</span>
            </span>
          </div>
          <div ref={scroller} className="relative grid flex-1 content-start gap-2 overflow-y-auto px-3 py-3">
            {items.map((it, n) => {
              if (it.kind === "day") {
                return (
                  <span
                    key={n}
                    className="justify-self-center rounded-lg bg-surface px-2 py-0.5 text-[11px] font-bold text-muted"
                  >
                    {it.text}
                  </span>
                );
              }
              if (it.kind === "in") {
                return (
                  <p
                    key={n}
                    className="mr-10 justify-self-start rounded-2xl rounded-bl-sm bg-surface px-3 py-2 text-sm font-semibold"
                  >
                    {it.text}
                  </p>
                );
              }
              return (
                <div key={n} ref={it.current ? current : undefined} className="ml-6 grid justify-items-end gap-1">
                  {it.current ? (
                    <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white">
                      Editando agora
                    </span>
                  ) : null}
                  {it.off ? (
                    <p className="w-full rounded-2xl rounded-br-sm border-2 border-dashed border-muted/40 px-3 py-2.5 text-sm font-semibold italic text-muted">
                      Desativada: o cliente não recebe esta mensagem
                    </p>
                  ) : (
                    <p
                      aria-live={it.current ? "polite" : undefined}
                      className={`min-w-0 max-w-full whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-chat-out px-3 py-2.5 text-sm font-semibold leading-5 ${
                        it.current ? "ring-2 ring-primary" : ""
                      }`}
                    >
                      <BubbleText text={it.text} salon={salon} />
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {confirmControl}
      {locked ? (
        <p className="flex items-start gap-1.5 px-1 text-xs font-semibold text-muted">
          <Icon name="lock" size={14} className="mt-0.5" />
          <span>Automático: {locked}</span>
        </p>
      ) : null}
    </aside>
  );
}
