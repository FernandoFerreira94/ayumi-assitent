"use client";

import { useState } from "react";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { WhoSheet, type FreePro } from "./WhoSheet";

const DOTS = 3;
const list = (names: string[]) => new Intl.ListFormat("pt-BR").format(names);

/**
 * Horário livre em Vagas: tocar abre o agendamento já com dia, horário e serviço. Com 2+ profissionais
 * (`free` preenchido), os pontinhos dizem quem está livre; com mais de uma livre, pergunta quem atende.
 */
export function SlotButton({
  date,
  time,
  serviceId,
  serviceName = "",
  dayLabel,
  free = [],
  busyNames = [],
}: {
  date: string;
  time: string;
  serviceId: string;
  serviceName?: string;
  dayLabel: string;
  free?: FreePro[];
  busyNames?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);

  const tap = () => {
    if (free.length > 1) {
      setAsked(true);
      setOpen(true);
    } else openNewAppointment({ date, time, serviceIds: [serviceId], professionalId: free[0]?.id });
  };

  return (
    <>
      <button
        type="button"
        onClick={tap}
        aria-label={`Agendar ${dayLabel} às ${time}${free.length ? `, livres: ${list(free.map((p) => p.name))}` : ""}`}
        className="grid min-h-11 min-w-14 content-center justify-items-center rounded-2xl border border-line bg-surface px-2 py-1.5 text-sm font-bold text-primary-text active:scale-95"
      >
        {time}
        {free.length ? (
          <span aria-hidden="true" className="flex items-center gap-0.5 pt-0.5 text-[10px] leading-none text-muted">
            {free.slice(0, DOTS).map((p) => (
              <span key={p.id} className="size-1.5 rounded-full" style={{ background: p.dot }} />
            ))}
            {free.length > DOTS ? `+${free.length - DOTS}` : null}
          </span>
        ) : null}
      </button>
      {asked ? (
        <WhoSheet
          open={open}
          onOpenChange={setOpen}
          date={date}
          time={time}
          serviceId={serviceId}
          title={`${dayLabel} · ${time} · ${serviceName}`}
          free={free}
          busyNames={busyNames}
        />
      ) : null}
    </>
  );
}
