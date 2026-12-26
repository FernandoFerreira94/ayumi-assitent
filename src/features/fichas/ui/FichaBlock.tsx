"use client";

import { useState } from "react";
import { Botao } from "@/components/ui/Botao";
import type { ColorData, LashData } from "../rules";
import type { FichaBlockData } from "../view";
import { ColorFormulaSheet } from "./ColorFormulaSheet";
import { FichaHistorySheet } from "./FichaHistorySheet";
import { LashMapSheet } from "./LashMapSheet";

const TITLE = { lash: "Mapa de cílios", color: "Fórmula de cor" } as const;
const CREATE = { lash: "Criar mapa de cílios", color: "Criar fórmula de cor" } as const;

const chip = "rounded-full border border-line bg-surface px-3 py-1 text-xs font-bold";
const num = (n: number) => String(n).replace(".", ",");

function productLine(p: ColorData["products"][number]): string {
  return `${p.brand ? `${p.brand} ` : ""}${p.name} · ${num(p.amount)} ${p.unit}`;
}

function LashDetails({ data }: { data: LashData }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="font-semibold text-muted">Comprimentos (mm)</span>
      <span className="flex gap-1.5 font-bold" aria-label={`Olho direito: ${data.right.join(", ")} milímetros`}>
        {data.right.map((mm, i) => (
          <span key={i} className="grid min-w-7 place-content-center rounded-lg bg-soft px-1.5 py-1 text-primary-text">
            {mm}
          </span>
        ))}
      </span>
    </div>
  );
}

function ColorDetails({ data }: { data: ColorData }) {
  const extra = [
    data.oxidantVol ? `Oxidante ${data.oxidantVol} vol` : null,
    data.ratio ? `proporção ${data.ratio}` : null,
    data.whitePct !== undefined ? `${num(data.whitePct)}% de brancos` : null,
  ].filter(Boolean);
  return (
    <div className="grid gap-1 text-xs">
      <ul className="grid gap-0.5 font-semibold">
        {data.products.map((p, i) => (
          <li key={i}>{productLine(p)}</li>
        ))}
      </ul>
      {extra.length ? <p className="font-semibold text-muted">{extra.join(" · ")}</p> : null}
    </div>
  );
}

/**
 * Bloco da ficha técnica no cartão da cliente: última versão, "Repetir" (abre a folha já preenchida) e
 * "Anteriores (N)". Sem versão salva, só o botão de criar.
 */
export function FichaBlock({
  clientId,
  clientName,
  block,
  nested,
  onChanged,
}: {
  clientId: string;
  clientName: string;
  block: FichaBlockData;
  nested: boolean;
  onChanged(): void;
}) {
  const { kind, last, count } = block;
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const title = TITLE[kind];
  const notes = last?.data.notes;
  const chips = last ? (kind === "lash" ? last.summary.split(", ") : [last.summary]) : [];

  const sheetProps = {
    clientId,
    clientName,
    nested,
    open: editing,
    onOpenChange: setEditing,
    onSaved: onChanged,
  };

  return (
    <section aria-label={title} className="glass grid gap-2 rounded-2xl px-4 py-3">
      <h3 className="flex items-baseline justify-between gap-2 text-xs font-bold uppercase tracking-wide text-muted">
        {title}
        {last ? <span className="normal-case tracking-normal">{last.day}</span> : null}
      </h3>
      {last ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <span key={c} className={chip}>
                {c}
              </span>
            ))}
          </div>
          {kind === "lash" ? <LashDetails data={last.data as LashData} /> : <ColorDetails data={last.data as ColorData} />}
          {notes ? <p className="text-xs font-semibold text-muted">{notes}</p> : null}
          <div className={count >= 2 ? "grid grid-cols-2 gap-2" : "grid gap-2"}>
            <Botao type="button" onClick={() => setEditing(true)} className="btn-tint min-h-11 rounded-full px-4 text-sm font-bold">
              Repetir
            </Botao>
            {count >= 2 ? (
              <Botao type="button" onClick={() => setHistory(true)} className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold">
                Anteriores ({count})
              </Botao>
            ) : null}
          </div>
        </>
      ) : (
        <Botao type="button" onClick={() => setEditing(true)} className="btn-tint min-h-11 rounded-full px-4 text-sm font-bold">
          {CREATE[kind]}
        </Botao>
      )}

      {kind === "lash" ? (
        <LashMapSheet {...sheetProps} initial={(last?.data as LashData | undefined) ?? null} />
      ) : (
        <ColorFormulaSheet {...sheetProps} initial={(last?.data as ColorData | undefined) ?? null} />
      )}
      {count >= 2 ? (
        <FichaHistorySheet
          clientId={clientId}
          clientName={clientName}
          kind={kind}
          nested={nested}
          open={history}
          onOpenChange={setHistory}
          onSaved={onChanged}
        />
      ) : null}
    </section>
  );
}
