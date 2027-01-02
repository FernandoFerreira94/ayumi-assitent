"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { OPEN_CONVERSATION } from "@/features/messaging/ConversationHost";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { loadRecent } from "./actions";
import { RecentList } from "./RecentList";
import type { RecentAction } from "./rules";

const OPEN_RECENT_ACTIONS = "bubbly:ultimas-acoes";
type Opening = { openId?: string; ask?: boolean };

/** Abre a folha "Últimas ações" por cima da tela atual; `openId` = a linha aberta; `ask` = já com o resumo dela. */
export function openRecentActions(openId?: string, ask = false) {
  window.dispatchEvent(new CustomEvent<Opening>(OPEN_RECENT_ACTIONS, { detail: { openId, ask } }));
}

export function RecentActionsHost() {
  const t = useTranslations("painel");
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ items: RecentAction[]; readOnly: boolean } | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [askId, setAskId] = useState<string | null>(null);
  /** Só a busca mais nova vale: uma resposta atrasada não volta a lista no tempo */
  const latest = useRef(0);

  /** `pick` só na abertura: depois de agir a linha aberta continua a mesma. */
  const load = useCallback(async (pick?: { openId?: string }) => {
    const call = ++latest.current;
    setError(null);
    const res = await orOffline(loadRecent());
    if (call !== latest.current) return;
    if (!res.ok) return setError(res.code);
    setView(res.data);
    if (pick) {
      const { items } = res.data;
      setOpenId(items.some((i) => i.id === pick.openId) ? pick.openId! : (items[0]?.id ?? null));
    }
  }, []);

  useEffect(() => {
    function onOpen(e: Event) {
      setOpen(true);
      setView(null);
      const { openId, ask } = (e as CustomEvent<Opening | null>).detail ?? {};
      setAskId(ask ? (openId ?? null) : null);
      void load({ openId });
    }
    // WhatsApp de uma linha: a folha sai da frente da conversa
    const close = () => setOpen(false);
    window.addEventListener(OPEN_RECENT_ACTIONS, onOpen);
    window.addEventListener(OPEN_CONVERSATION, close);
    return () => {
      window.removeEventListener(OPEN_RECENT_ACTIONS, onOpen);
      window.removeEventListener(OPEN_CONVERSATION, close);
    };
  }, [load]);

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={setOpen} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          aria-describedby={undefined}
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet sheet-solid z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <Drawer.Title className="px-5 pb-3 pr-14 text-xl font-bold md:px-0">{t("recentes.titulo")}</Drawer.Title>
          <div className={`${SHEET_SCROLL} grid content-start gap-2`}>
            {error ? (
              <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-base font-semibold text-fail">
                {messageFor(error)}
                <Botao type="button" onClick={() => void load({})} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                  {t("tentarDeNovo")}
                </Botao>
              </div>
            ) : null}
            {!view ? (
              error ? null : (
                <div className="grid gap-2" aria-busy="true" aria-label={t("recentes.carregando")}>
                  <div className="skel h-20 rounded-2xl" />
                  <div className="skel h-20 rounded-2xl" />
                  <div className="skel h-20 rounded-2xl" />
                </div>
              )
            ) : (
              // Com erro numa recarga a lista continua: o resultado do que acabou de ser desfeito não some
              <RecentList
                items={view.items}
                readOnly={view.readOnly}
                openId={openId}
                onOpenRow={(id) => setOpenId((current) => (current === id ? null : id))}
                onChanged={() => void load()}
                      askId={askId}
              />
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
