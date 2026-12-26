"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { loadFichaVersions } from "../actions";
import { lengthRange, type ColorData, type FichaKind, type LashData } from "../rules";
import type { FichaView } from "../view";
import { ColorFormulaSheet } from "./ColorFormulaSheet";
import { LashMapSheet } from "./LashMapSheet";

const TITLE: Record<FichaKind, string> = { lash: "Mapas anteriores", color: "Fórmulas anteriores" };

/** Linha da lista: "D 0,07 · 8 a 12" para o mapa; o resumo da fórmula para cor. */
function rowText(kind: FichaKind, v: FichaView): string {
  if (kind === "color") return v.summary;
  const lash = v.data as LashData;
  return `${lash.curl} ${lash.thickness.replace(".", ",")} · ${lengthRange(lash)}`;
}

/**
 * Lista das versões anteriores da ficha. Tocar numa abre a folha do tipo só para leitura; "Usar este mapa" /
 * "Usar esta fórmula" grava como versão nova e `onSaved` avisa o cartão para recarregar.
 */
export function FichaHistorySheet({
  clientId,
  clientName,
  kind,
  nested,
  open,
  onOpenChange,
  onSaved,
}: {
  clientId: string;
  clientName: string;
  kind: FichaKind;
  nested: boolean;
  open: boolean;
  onOpenChange(v: boolean): void;
  onSaved(): void;
}) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; items: FichaView[] | null } | null>(null);
  const [picked, setPicked] = useState<FichaView | null>(null);
  const key = `${clientId}:${kind}:${attempt}`;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadFichaVersions(clientId, kind)
      .catch(() => null)
      .then((res) => alive && setLoaded({ key, items: res?.ok ? res.data : null }));
    return () => {
      alive = false;
    };
  }, [open, clientId, kind, key]);

  const ready = loaded?.key === key ? loaded : null;

  return (
    <>
      <Root direction={side} open={open} onOpenChange={onOpenChange}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto h-[min(70dvh,calc(100dvh-env(safe-area-inset-top)-16px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <div className={SHEET_SCROLL}>
              <Drawer.Title className="pb-1 pr-12 text-xl font-bold">{TITLE[kind]}</Drawer.Title>
              <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
                {clientName.split(/\s+/)[0]}, da mais recente à mais antiga.
              </Drawer.Description>
              {!ready ? (
                <div className="grid gap-2" aria-busy="true" aria-label="Carregando">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-12 animate-pulse rounded-2xl bg-line/60" />
                  ))}
                </div>
              ) : !ready.items ? (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail"
                >
                  Não deu para carregar.
                  <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-11 px-2 font-bold underline">
                    Tentar de novo
                  </button>
                </div>
              ) : (
                <ul className="glass divide-y divide-line rounded-2xl px-4">
                  {ready.items.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => setPicked(v)}
                        className="flex min-h-11 w-full items-center justify-between gap-3 py-3 text-left text-sm"
                      >
                        <span className="min-w-0 font-semibold">
                          {v.day} <span className="text-muted">· {rowText(kind, v)}</span>
                        </span>
                        <span aria-hidden="true" className="text-muted">
                          ›
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Root>

      {picked && kind === "lash" ? (
        <LashMapSheet
          clientId={clientId}
          clientName={clientName}
          initial={picked.data as LashData}
          nested
          readOnly
          open
          onOpenChange={(v) => !v && setPicked(null)}
          onSaved={() => {
            setPicked(null);
            onOpenChange(false);
            onSaved();
          }}
        />
      ) : null}
      {picked && kind === "color" ? (
        <ColorFormulaSheet
          clientId={clientId}
          clientName={clientName}
          initial={picked.data as ColorData}
          nested
          readOnly
          open
          onOpenChange={(v) => !v && setPicked(null)}
          onSaved={() => {
            setPicked(null);
            onOpenChange(false);
            onSaved();
          }}
        />
      ) : null}
    </>
  );
}
