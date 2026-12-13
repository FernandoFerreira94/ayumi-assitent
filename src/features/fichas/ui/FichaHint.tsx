"use client";

import { useCallback, useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { saveFicha, loadFichaHint } from "../actions";
import type { ColorData, FichaKind, LashData } from "../rules";
import type { FichaBlockData } from "../view";
import { ColorFormulaSheet } from "./ColorFormulaSheet";
import { takeDraft } from "./draft";
import { LashMapSheet } from "./LashMapSheet";

const TITLE: Record<FichaKind, string> = { lash: "Mapa de cílios", color: "Fórmula de cor" };
const CREATE: Record<FichaKind, string> = { lash: "Criar mapa de cílios", color: "Criar fórmula de cor" };
const ASK: Record<FichaKind, string> = { lash: "Salvar o mapa de hoje?", color: "Salvar a fórmula de hoje?" };

/**
 * Ao concluir o atendimento: se a folha da ficha foi fechada sem salvar, oferece salvar o rascunho.
 * Concluir nunca espera por isso: é só um aviso, sem retorno.
 */
export function askSaveDraft(appointmentId: string, clientId: string): void {
  const draft = takeDraft(appointmentId);
  if (!draft) return;
  notify.ask(ASK[draft.kind], "Salvar", () => {
    void saveFicha({ clientId, kind: draft.kind, data: draft.data, appointmentId }).then((res) => {
      if (res.ok) notify.success(draft.kind === "lash" ? "Mapa salvo" : "Fórmula salva");
      else notify.error(res.code);
    });
  });
}

/** Ficha da cliente dentro do agendamento: uma linha por tipo ativo, que abre a folha ligada a este agendamento. */
export function FichaHint({
  clientId,
  clientName,
  appointmentId,
  nested,
}: {
  clientId: string;
  clientName: string;
  appointmentId: string;
  nested: boolean;
}) {
  const [blocks, setBlocks] = useState<FichaBlockData[]>([]);
  const [openKind, setOpenKind] = useState<FichaKind | null>(null);

  const load = useCallback(
    () =>
      loadFichaHint(clientId).then((res) => {
        if (res.ok) setBlocks(res.data);
      }),
    [clientId],
  );

  useEffect(() => {
    // Busca ao montar; sem tipos ativos o resultado fica vazio e nada aparece
    void load();
  }, [load]);

  if (blocks.length === 0) return null;
  const lastOf = (kind: FichaKind) => blocks.find((b) => b.kind === kind)?.last?.data ?? null;

  return (
    <>
      {blocks.map((b) => (
        <button
          key={b.kind}
          type="button"
          onClick={() => setOpenKind(b.kind)}
          className="btn-glass flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-bold"
        >
          <span className="min-w-0 flex-1 truncate">
            {b.last ? (
              <>
                {TITLE[b.kind]}{" "}
                <span className="font-semibold text-muted">
                  · Último: {b.last.day} · {b.last.summary}
                </span>
              </>
            ) : (
              CREATE[b.kind]
            )}
          </span>
          <span aria-hidden>›</span>
        </button>
      ))}
      <LashMapSheet
        clientId={clientId}
        clientName={clientName}
        initial={lastOf("lash") as LashData | null}
        appointmentId={appointmentId}
        nested={nested}
        open={openKind === "lash"}
        onOpenChange={(v) => setOpenKind(v ? "lash" : null)}
        onSaved={() => void load()}
      />
      <ColorFormulaSheet
        clientId={clientId}
        clientName={clientName}
        initial={lastOf("color") as ColorData | null}
        appointmentId={appointmentId}
        nested={nested}
        open={openKind === "color"}
        onOpenChange={(v) => setOpenKind(v ? "color" : null)}
        onSaved={() => void load()}
      />
    </>
  );
}
