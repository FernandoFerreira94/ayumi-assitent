"use client";

import Link from "next/link";
import { use } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { weekdayOf } from "@/features/hours/slots";
import type { DayLine } from "./day-line";
import { DrawerGlass } from "./drawer-glass";

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** Dia sem ninguém: o mascote do salão e o que fazer agora. */
export function EmptyDay({ date, isToday, line, professionalId }: {
  date: string;
  isToday: boolean;
  line: DayLine;
  professionalId?: string;
}) {
  const glass = use(DrawerGlass);
  const weekday = weekdayOf(date);
  const name = WEEKDAYS[weekday];
  const onDay = `${weekday === 0 || weekday === 6 ? "no" : "na"} ${name.toLowerCase()}`;
  const free = line.gaps.length > 0;
  // Sem vaga fora de hoje (férias, bloqueio, dia que passou) não é "livre"
  const title = line.closed
    ? `Fechado ${onDay}`
    : isToday
      ? "Ninguém mais para hoje"
      : free
        ? `${name} está livre`
        : `Nenhum atendimento ${onDay}`;

  return (
    <div className="next-empty">
      <Mascot mood="happy" size={104} />
      <p className="next-name">{title}</p>
      <p className="next-hint">
        {free ? "Chame quem está na hora de voltar ou divulgue os horários vagos." : "Chame quem está na hora de voltar."}
      </p>
      <button
        type="button"
        data-glass-host={glass || undefined}
        className={glass ? "next-primary is-vidro" : "btn-tint next-primary"}
        onClick={() => openNewAppointment({ date, professionalId })}
      >
        {glass ? <GlassFill kind="action" /> : null}
        <Icon name="plus" size={18} />
        Agendar
      </button>
      {free ? (
        <Link href="/vagas" className="next-link">
          Ver horários vagos
          <Icon name="arrowRight" size={15} />
        </Link>
      ) : null}
    </div>
  );
}
