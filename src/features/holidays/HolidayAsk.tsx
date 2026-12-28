"use client";

import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { holidayDay } from "@/features/owner-notices/texts";
import { orOffline } from "@/lib/or-offline";
import { answerHoliday } from "./actions";
import type { HolidayAskInfo } from "./core";

/** Conteúdo do diálogo do aviso de 7 dias: manter a folga ou abrir para atendimento. */
export function HolidayAsk({
  noticeId,
  holiday,
  onClose,
}: {
  noticeId: string;
  holiday: HolidayAskInfo;
  onClose: () => void;
}) {
  const [pending, startT] = useTransition();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const { state, clients, date } = holiday;

  function answer(open: boolean) {
    setChosen(open);
    startT(async () => {
      const res = await orOffline(answerHoliday(noticeId, open));
      if (!res.ok) return void notify.error(res.code, () => answer(open));
      notify.success(open ? "Dia aberto para atendimento" : "Folga mantida");
      onClose();
    });
  }

  return (
    <div className="notif-panel grid w-[min(92vw,400px)] gap-3 rounded-[28px] p-5">
      <h2 className="text-xl font-bold">{holiday.name}</h2>
      {state === "off" ? (
        <>
          <p className="text-base font-semibold">
            {holidayDay(date)}, está como folga. Ninguém consegue marcar nesse dia.
          </p>
          {clients ? (
            <p className="text-sm font-semibold text-muted">
              {clients === 1
                ? "1 cliente já estava marcado e continua na agenda."
                : `${clients} clientes já estavam marcados e continuam na agenda.`}
            </p>
          ) : null}
          <Botao
            type="button"
            onClick={() => answer(false)}
            disabled={pending}
            className="btn-tint min-h-12 rounded-full px-4 font-bold disabled:opacity-60"
          >
            {pending && chosen === false ? "Salvando…" : "Manter folga"}
          </Botao>
          <Botao
            type="button"
            onClick={() => answer(true)}
            disabled={pending}
            className="btn-glass min-h-12 rounded-full px-4 font-bold disabled:opacity-60"
          >
            {pending && chosen ? "Abrindo…" : "Abrir para atendimento"}
          </Botao>
        </>
      ) : (
        <>
          <p className="text-base font-semibold">
            {state === "open" ? "Esse dia já está aberto para atendimento." : "Esse feriado já passou."}
          </p>
          <Botao type="button" onClick={onClose} className="btn-tint min-h-12 rounded-full px-4 font-bold">
            Fechar
          </Botao>
        </>
      )}
    </div>
  );
}
