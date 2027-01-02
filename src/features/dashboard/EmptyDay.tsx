"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { use } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { weekdayOf } from "@/features/hours/slots";
import type { DayLine } from "./day-line";
import { DrawerGlass } from "./drawer-glass";

/** Dia sem ninguém: o mascote do salão e o que fazer agora. */
export function EmptyDay({ date, isToday, line, professionalId }: {
  date: string;
  isToday: boolean;
  line: DayLine;
  professionalId?: string;
}) {
  const t = useTranslations("painel");
  const glass = use(DrawerGlass);
  const weekday = weekdayOf(date);
  const name = t(`vazio.nomes.${weekday}`);
  const noDia = t(`vazio.noDia.${weekday}`);
  const free = line.gaps.length > 0;
  // Sem vaga fora de hoje (férias, bloqueio, dia que passou) não é "livre"
  const title = line.closed
    ? t("vazio.fechado", { noDia })
    : isToday
      ? t("vazio.ninguemHoje")
      : free
        ? t("vazio.diaLivre", { dia: name })
        : t("vazio.nenhum", { noDia });

  return (
    <div className="next-empty">
      <Mascot mood="happy" size={104} />
      <p className="next-name">{title}</p>
      <p className="next-hint">
        {free ? t("vazio.chameEDivulgue") : t("vazio.chame")}
      </p>
      <button
        type="button"
        data-glass-host={glass || undefined}
        className={glass ? "next-primary is-vidro" : "btn-tint next-primary"}
        onClick={() => openNewAppointment({ date, professionalId })}
      >
        {glass ? <GlassFill kind="action" /> : null}
        <Icon name="plus" size={18} />
        {t("agendar")}
      </button>
      {free ? (
        <Link href="/vagas" className="next-link">
          {t("vazio.verVagos")}
          <Icon name="arrowRight" size={15} />
        </Link>
      ) : null}
    </div>
  );
}
