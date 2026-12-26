"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { exportSubtitle } from "../core";
import type { ProRow } from "../load";

const chip =
  "flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-4 text-sm font-bold aria-pressed:bg-surface aria-pressed:shadow-sm";
const option = "flex min-h-16 w-full items-center gap-3 rounded-2xl bg-soft/60 px-4 py-3 text-left";

/**
 * Exportar (prancha tela 2c): PDF (a página de impressão, em nova aba) ou Planilha (o CSV da rota), do período
 * carregado (`p`, o mesmo `?p=` da Gestão). O filtro por profissional fica dentro da folha, para não poluir a tela.
 * Só aparece para a dona; com a comissão desligada o PDF e a planilha saem sem dinheiro. A rota e a página conferem
 * de novo no servidor.
 */
export function ExportSheet({
  p,
  label,
  pros,
  seeMoney,
}: {
  p: string;
  label: string;
  pros: Pick<ProRow, "professionalId" | "name">[];
  seeMoney: boolean;
}) {
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [only, setOnly] = useState<string | null>(null);
  const query = new URLSearchParams({ p, ...(only ? { profissional: only } : {}) }).toString();

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={setOpen}>
      <Botao como={Drawer.Trigger} className="btn-glass ml-auto flex min-h-11 items-center gap-2 rounded-full px-4 font-bold">
        <Icon name="download" size={18} />
        Exportar
      </Botao>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet sheet-solid z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Handle className="mb-3 md:hidden" />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="text-xl font-bold">Exportar {label}</Drawer.Title>
            <Drawer.Description className="mb-4 text-sm font-semibold text-muted">
              {exportSubtitle(seeMoney)}
            </Drawer.Description>

            <div className="grid gap-2">
              <a href={`/gestao/imprimir?${query}`} target="_blank" rel="noopener" className={option}>
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-white">
                  <Icon name="share" size={20} />
                </span>
                <span className="grid">
                  <b>PDF</b>
                  <span className="text-sm font-semibold text-muted">Para imprimir ou mandar para a equipe</span>
                </span>
              </a>
              <a href={`/api/gestao/planilha?${query}`} download className={option}>
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ok text-white">
                  <Icon name="download" size={20} />
                </span>
                <span className="grid">
                  <b>Planilha</b>
                  <span className="text-sm font-semibold text-muted">Abre no Excel ou no Google Planilhas</span>
                </span>
              </a>
            </div>

            <div role="group" aria-label="Profissional" className="mt-4 flex gap-1 overflow-x-auto rounded-full bg-soft p-1">
              <button type="button" aria-pressed={only === null} onClick={() => setOnly(null)} className={chip}>
                Todas
              </button>
              {pros.map((x) => (
                <button
                  key={x.professionalId}
                  type="button"
                  aria-pressed={only === x.professionalId}
                  onClick={() => setOnly(x.professionalId)}
                  className={chip}
                >
                  {x.name}
                </button>
              ))}
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
