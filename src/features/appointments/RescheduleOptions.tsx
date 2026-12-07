"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { notify } from "@/components/feedback/toast";
import { formatDatePref, type DatePref } from "@/features/messaging/date-pref";
import { loadRescheduleOptions, rescheduleAppointment } from "./actions";
import { notifyLinkCleared } from "@/features/payments/link-cleared";
import { NotifyAsk } from "./NotifyAsk";
import { ReservedAsk } from "./ReservedAsk";
import type { SlotOption } from "./reschedule-options";
import { showRescheduleNotice } from "./reschedule-notice";
import { warnSync } from "./sync-warning";

type Loaded = { pref: DatePref | null; options: SlotOption[]; durationMin: number };

const dayShort = (date: string) => {
  const d = new Date(`${date}T12:00:00-03:00`);
  const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" })
    .format(d)
    .replace(".", "");
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
};

/**
 * Pedido de remarcar pelo WhatsApp: mostra o que a cliente pediu e até 4 horários livres perto disso
 * (tentando manter o horário já agendado). Tocar num horário pergunta se avisa a cliente e remarca.
 */
export function RescheduleOptions({ id, clientName, onSettled }: { id: string; clientName: string; onSettled?: () => void }) {
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<SlotOption | null>(null);
  const [reserved, setReserved] = useState<{ id: string; slot: SlotOption; notifyClient: boolean } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    loadRescheduleOptions(id)
      .then((r) => {
        if (!alive) return;
        if (r.ok) setData(r.data);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id]);

  function move(slot: SlotOption, notifyClient: boolean, replace?: { reservedId: string; notifyClient: boolean }) {
    if (!data) return;
    start(async () => {
      const res = await rescheduleAppointment(id, slot.date, slot.time, data.durationMin, notifyClient, replace).catch(
        () => null,
      );
      setPicked(null);
      setReserved(null);
      if (!res || !res.ok) {
        // Alguém reservou esse horário depois da busca: pergunta se mantém ou cancela
        if (res && res.code === "SLOT_RESERVED" && res.reservedId) {
          setReserved({ id: res.reservedId, slot, notifyClient });
          return;
        }
        notify.error(res ? res.code : "NETWORK");
        return;
      }
      warnSync(res.data.sync);
      if (notifyClient) showRescheduleNotice(res.data.notice, clientName.split(" ")[0] ?? clientName);
      notify.success(`Remarcado para ${dayShort(slot.date)} às ${slot.time}`);
      if (res.data.linkCleared) notifyLinkCleared();
      onSettled?.();
      router.refresh();
    });
  }

  const pref = data?.pref ?? null;
  const askedBusy = !!(pref?.date && pref.time) && !data?.options.some((o) => o.exact);
  return (
    <div className="grid gap-2 rounded-2xl bg-wait-bg px-3 py-3 text-wait">
      <p className="text-sm font-semibold">
        {pref ? (
          <>
            Pediu: <b>{formatDatePref(pref)}</b>
          </>
        ) : (
          "Pediu para remarcar e ainda não disse o dia."
        )}
      </p>
      {askedBusy ? <p className="text-sm font-semibold">Esse horário está ocupado. Mais próximos:</p> : null}
      {failed ? (
        <p className="text-sm font-semibold">Não deu para buscar horários livres. Use Remarcar abaixo.</p>
      ) : !data ? (
        <div className="grid grid-cols-2 gap-2" aria-busy="true" aria-label="Buscando horários livres">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-2xl bg-white/60" />
          ))}
        </div>
      ) : data.options.length ? (
        <div className="grid grid-cols-2 gap-2">
          {data.options.map((o, i) => {
            const best = i === 0 && !!pref;
            return (
              <button
                key={`${o.date}-${o.time}`}
                type="button"
                disabled={pending}
                onClick={() => setPicked(o)}
                aria-label={`Remarcar para ${dayShort(o.date)} às ${o.time}`}
                className={`grid min-h-16 rounded-2xl border-[1.5px] px-3 py-2 text-left text-fg ${best ? "border-primary bg-soft" : "border-line bg-white"}`}
              >
                <span className="text-[13px] font-bold text-muted">{dayShort(o.date)}</span>
                <span className={`text-2xl font-bold tabular-nums ${best ? "text-primary-text" : ""}`}>{o.time}</span>
                {best ? (
                  <span className="text-[11.5px] font-bold text-primary-text">
                    {o.exact ? "Livre no pedido" : "Mais perto do pedido"}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-sm font-semibold">Sem horário livre perto desse dia. Combine pela conversa.</p>
      )}
      <ReservedAsk
        reservedId={reserved?.id ?? ""}
        open={!!reserved}
        onKeep={() => setReserved(null)}
        onReplace={(replaceNotify) =>
          reserved &&
          move(reserved.slot, reserved.notifyClient, { reservedId: reserved.id, notifyClient: replaceNotify })
        }
      />
      {picked ? (
        <NotifyAsk
          title={`Remarcar para ${dayShort(picked.date)} às ${picked.time}?`}
          text="Avisar o cliente no WhatsApp?"
          yesLabel="Remarcar e avisar"
          noLabel="Remarcar sem avisar"
          busy={pending}
          onYes={() => move(picked, true)}
          onNo={() => move(picked, false)}
          onBack={() => setPicked(null)}
        />
      ) : null}
    </div>
  );
}
