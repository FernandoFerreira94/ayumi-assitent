"use client";

import { Sheet } from "./Sheet";
import { Botao } from "@/components/ui/Botao";
import type { OfficialView } from "./official";

const STATE = {
  ok: ["Aprovado", "bg-ok-bg text-ok"],
  pending: ["Em análise", "bg-wait-bg text-wait"],
  rejected: ["Recusado", "bg-soft text-fail"],
} as const;

/** Tela 7: cada aviso e como está na Meta. */
export function NoticesSheet({
  open,
  notices,
  onClose,
}: {
  open: boolean;
  notices: OfficialView["notices"];
  onClose: () => void;
}) {
  const rejected = notices.filter((n) => n.state === "rejected").map((n) => n.label);
  return (
    <Sheet
      open={open}
      title="Avisos"
      onClose={onClose}
      actions={
        <Botao type="button" className="btn-glass min-h-13 rounded-full px-5 font-bold" onClick={onClose}>
          Fechar
        </Botao>
      }
    >
      <ul className="overflow-hidden rounded-[22px] border border-line bg-bg">
        {notices.map((n) => (
          <li key={n.key} className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 first:border-t-0">
            <span className="font-bold">{n.label}</span>
            <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-bold ${STATE[n.state][1]}`}>
              {STATE[n.state][0]}
            </span>
          </li>
        ))}
      </ul>
      {rejected.length ? (
        <div>
          <p className="font-bold">
            {rejected.join(", ")} {rejected.length > 1 ? "não estão saindo" : "não está saindo"}
          </p>
          <p className="text-muted">O Bubbly já foi avisado e vai corrigir o texto. Você não precisa fazer nada.</p>
        </div>
      ) : null}
    </Sheet>
  );
}
