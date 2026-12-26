"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { sheetClass, SidePanelClose, SHEET_SCROLL, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { openNewAppointment } from "@/features/appointments/QuickBook";

export type FreePro = { id: string; name: string; dot: string; bookedToday: number };

const count = (n: number) => `${n} ${n === 1 ? "atendimento" : "atendimentos"} no dia`;

/** "Quem atende?": o horário tocado tem mais de uma profissional livre. Já vem marcada a de dia mais vazio. */
export function WhoSheet({
  open,
  onOpenChange,
  date,
  time,
  serviceId,
  title,
  free,
  busyNames,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  time: string;
  serviceId: string;
  /** "Qui, 10 de dezembro · 14:00 · Corte". */
  title: string;
  free: FreePro[];
  busyNames: string[];
}) {
  const side = useSheetSide();
  const emptiest = free.reduce((a, b) => (b.bookedToday < a.bookedToday ? b : a), free[0]!);
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = free.some((p) => p.id === picked) ? picked! : emptiest.id;

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} direction={side}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          aria-describedby={undefined}
          className={sheetClass(side, "fixed inset-x-0 bottom-0 max-h-[85dvh] rounded-t-3xl pt-3", "z-50 flex flex-col bg-surface")}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <p className="text-sm font-semibold text-muted">{title}</p>
            <Drawer.Title className="pb-3 text-xl font-bold">Quem atende?</Drawer.Title>
            <div role="radiogroup" aria-label="Quem atende" className="grid gap-2">
              {free.map((p) => {
                const on = p.id === chosen;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPicked(p.id)}
                    className={`flex min-h-16 items-center gap-3 rounded-2xl border px-4 py-2 text-left ${on ? "border-primary bg-soft" : "border-line"}`}
                  >
                    <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: p.dot }} />
                    <span className="grid flex-1">
                      <span className="font-bold">{p.name}</span>
                      <span className="text-sm font-semibold text-muted">{count(p.bookedToday)}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`size-5 shrink-0 rounded-full border-2 ${on ? "border-[6px] border-primary" : "border-line"}`}
                    />
                  </button>
                );
              })}
            </div>
            {busyNames.length ? (
              <p className="pt-2 text-sm font-semibold text-muted">Sem este horário: {busyNames.join(", ")}.</p>
            ) : null}
            <Botao
              type="button"
              onClick={() => {
                onOpenChange(false);
                openNewAppointment({ date, time, serviceIds: [serviceId], professionalId: chosen });
              }}
              className="btn-tint mt-4 min-h-13 w-full rounded-full px-5 font-bold"
            >
              Continuar agendamento
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
