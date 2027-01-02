"use client";

import { useFormat } from "@/i18n/useFormat";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { saveHolidayOpen } from "@/features/holidays/actions";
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
  /** Folga de feriado: não se remove, abre para atendimento. */
  holiday?: { date: string; canOpen: boolean };
};

export function BlockCard({ id, date, start, end, reason, professionalId, range, clashes = 0, holiday }: Props) {
  const t = useTranslations("painel");
  const fmt = useFormat();
  const [pending, startT] = useTransition();
  const removeLabel = !range ? t("bloqueio.remover") : range.days === 1 ? t("bloqueio.removerDia") : t("bloqueio.removerDias", { n: range.days });

  function openHoliday(date: string) {
    startT(async () => {
      const res = await orOffline(saveHolidayOpen(date, true));
      if (!res.ok) return void notify.error(res.code, () => openHoliday(date));
      notify.undoable(t("bloqueio.diaAberto"), async () => {
        const back = await orOffline(saveHolidayOpen(date, false));
        if (back.ok) notify.success(t("bloqueio.folgaRestaurada"));
        else notify.error(back.code);
      });
    });
  }

  function remove() {
    startT(async () => {
      const res = await orOffline(deleteBlock(id));
      if (!res.ok) return void notify.error(res.code, remove);
      notify.undoable(t("bloqueio.removido"), async () => {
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
        if (back.ok) notify.success(t("bloqueio.restaurado"));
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
              {periodText(range.from, range.to, t, fmt.locale)} · {daysLabel(range.days, t)}
            </p>
            {reason ? <p className="text-sm font-semibold text-muted">{reason}</p> : null}
            {clashes ? (
              <p className="text-sm font-semibold">
                {clashes === 1 ? t("bloqueio.umAinda") : `${clashes} clientes ainda marcados`}{" "}{t("bloqueio.nessesDias")}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <p className="font-bold">
              <span className="text-primary-text">
                {start}–{end}
              </span>{" "}
              {t("bloqueio.bloqueadoPonto")}
            </p>
            {reason ? <p className="text-sm font-semibold text-muted">{reason}</p> : null}
          </>
        )}
      </div>
      {holiday ? (
        holiday.canOpen ? (
          <Botao
            type="button"
            onClick={() => openHoliday(holiday.date)}
            disabled={pending}
            className="btn-glass min-h-11 w-full shrink-0 rounded-full px-4 text-sm font-bold disabled:opacity-60"
          >
            {pending ? t("abrindo") : t("bloqueio.abrirAtendimento")}
          </Botao>
        ) : null
      ) : (
        <Botao
          type="button"
          onClick={remove}
          disabled={pending}
          className={`btn-glass min-h-11 shrink-0 rounded-full px-4 text-sm font-bold disabled:opacity-60 ${range ? "w-full" : ""}`}
        >
          {pending ? t("removendo") : removeLabel}
        </Botao>
      )}
    </li>
  );
}
