"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { Gatilho } from "@/components/ui/Gatilho";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { loadAppointmentHistory, type HistoryView } from "./actions";
import { keepSlotTogether } from "./text";

/** Botão "Histórico" do cartão: quem marcou, mudou, confirmou ou cancelou o horário. Carrega ao abrir. */
export function AppointmentHistorySheet({
  id,
  nested,
  triggerClassName,
}: {
  id: string;
  nested: boolean;
  triggerClassName: string;
}) {
  const t = useTranslations("painel");
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<HistoryView | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);

  function load() {
    setView(null);
    setError(null);
    loadAppointmentHistory(id)
      .then((r) => (r.ok ? setView(r.data) : setError(r.code)))
      .catch(() => setError("NETWORK"));
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) load();
  }

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Gatilho className={triggerClassName}>
        <Icon name="clock" size={18} />
        {t("historico.titulo")}
      </Gatilho>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          aria-describedby={undefined}
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            // Leitura sobre o cartão: opaca, para o que está atrás não se misturar com o texto
            "sheet sheet-solid z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <Drawer.Title className="px-5 pb-3 pr-14 text-xl font-bold md:px-0">{t("historico.doHorario")}</Drawer.Title>
          <div className={`${SHEET_SCROLL} grid content-start gap-2`}>
            {error ? (
              <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-base font-semibold text-fail">
                {messageFor(error)}
                <Botao type="button" onClick={load} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                  {t("tentarDeNovo")}
                </Botao>
              </div>
            ) : !view ? (
              <div className="grid gap-2" aria-busy="true" aria-label={t("historico.carregando")}>
                <div className="skel h-20 rounded-2xl" />
                <div className="skel h-20 rounded-2xl" />
              </div>
            ) : (
              <>
                <ol className="grid gap-2">
                  {view.entries.map((e) => (
                    <li key={e.id} className="glass rounded-2xl px-4 py-3">
                      <p className="text-balance font-bold leading-snug">{keepSlotTogether(e.title)}</p>
                      <p className="flex flex-wrap justify-between gap-x-3 text-sm font-semibold text-muted">
                        <span>{e.who}</span>
                        <span className="tabular-nums">{e.when}</span>
                      </p>
                    </li>
                  ))}
                </ol>
                {view.noRecordBefore ? (
                  <p className="pt-1 text-center text-sm font-semibold text-muted">{view.noRecordBefore}</p>
                ) : null}
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
