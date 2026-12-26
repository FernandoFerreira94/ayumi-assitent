"use client";

import { useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { createBlock, deleteBlock } from "./actions";
import { daysLabel, periodText, type DayRange } from "./days";
import { orOffline } from "@/lib/or-offline";

type Props = {
  id: string;
  date: string;
  start: string;
  end: string;
  reason: string | null;
  /** De quem é o bloqueio (null = o salão todo): o Desfazer devolve à mesma pessoa. */
  professionalId?: string | null;
  /** Dia inteiro: o cartão fala do período e remove tudo. */
  range?: DayRange | null;
  /** Clientes ainda marcados no período. */
  clashes?: number;
};

export function BlockCard({ id, date, start, end, reason, professionalId, range, clashes = 0 }: Props) {
  const [pending, startT] = useTransition();
  const removeLabel = !range ? "Remover" : range.days === 1 ? "Remover o dia" : `Remover os ${range.days} dias`;

  function remove() {
    startT(async () => {
      const res = await orOffline(deleteBlock(id));
      if (!res.ok) return void notify.error(res.code, remove);
      notify.undoable("Bloqueio removido", async () => {
        const fd = new FormData();
        if (range) {
          fd.set("mode", "days");
          fd.set("date", range.from);
          fd.set("endDate", range.to);
          fd.set("force", "1"); // os clientes já estavam marcados quando o período foi bloqueado
        } else {
          fd.set("date", date);
          fd.set("start", start);
          fd.set("end", end);
        }
        if (reason) fd.set("reason", reason);
        if (professionalId) fd.set("professionalId", professionalId);
        const back = await orOffline(createBlock(null, fd));
        if (back.ok) notify.success("Bloqueio restaurado");
        else notify.error(back.code);
      });
    });
  }

  return (
    <li className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3" aria-busy={pending}>
      <span
        className="grid size-10 shrink-0 place-content-center rounded-full bg-soft/70 text-primary-text"
        aria-hidden="true"
      >
        <Icon name="lock" />
      </span>
      <div className="min-w-0 flex-1">
        {range ? (
          <>
            <p className="font-bold text-primary-text">
              {periodText(range.from, range.to)} · {daysLabel(range.days)}
            </p>
            {reason ? <p className="text-sm font-semibold text-muted">{reason}</p> : null}
            {clashes ? (
              <p className="text-sm font-semibold">
                {clashes === 1 ? "1 cliente ainda marcado" : `${clashes} clientes ainda marcados`} nesses dias.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <p className="font-bold">
              <span className="text-primary-text">
                {start}–{end}
              </span>{" "}
              · Bloqueado
            </p>
            {reason ? <p className="text-sm font-semibold text-muted">{reason}</p> : null}
          </>
        )}
      </div>
      <Botao
        type="button"
        onClick={remove}
        disabled={pending}
        className={`btn-glass min-h-11 shrink-0 rounded-full px-4 text-sm font-bold disabled:opacity-60 ${range ? "w-full" : ""}`}
      >
        {pending ? "Removendo…" : removeLabel}
      </Botao>
    </li>
  );
}
