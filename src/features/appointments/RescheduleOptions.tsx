"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { formatDatePref, type DatePref } from "@/features/messaging/date-pref";
import { loadRescheduleOptions, rescheduleAppointment, type RescheduleOptionsData } from "./actions";
import { notifyLinkCleared } from "@/features/payments/link-cleared";
import { NotifyAsk } from "./NotifyAsk";
import { ReservedAsk } from "./ReservedAsk";
import type { SlotOption } from "./reschedule-options";
import { showRescheduleNotice } from "./reschedule-notice";
import { warnSync } from "./sync-warning";

type Loaded = RescheduleOptionsData;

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
export function RescheduleOptions({
  id,
  clientName,
  onSettled,
  cancelAsked = false,
}: {
  id: string;
  clientName: string;
  onSettled?: () => void;
  /** O pedido é de cancelar: o texto muda e os horários ficam como segunda opção */
  cancelAsked?: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<SlotOption | null>(null);
  const [reserved, setReserved] = useState<{ id: string; slot: SlotOption; notifyClient: boolean } | null>(null);
  const [pending, start] = useTransition();

  const alive = useRef(true);
  const busy = useRef(false);

  const load = useCallback(() => {
    loadRescheduleOptions(id)
      .then((r) => {
        if (!alive.current) return;
        if (r.ok) setData(r.data);
        else setFailed(true);
      })
      .catch(() => alive.current && setFailed(true));
  }, [id]);

  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  function move(slot: SlotOption, notifyClient: boolean, replace?: { reservedId: string; notifyClient: boolean }) {
    // Toque duplo rápido: a segunda chamada entra antes do `pending` refletir na tela
    if (!data || busy.current) return;
    busy.current = true;
    start(async () => {
      try {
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
          // A lista pode estar velha (horário tomado por outra pessoa): busca de novo e limpa a seleção
          setData(null);
          load();
          return;
        }
        warnSync(res.data.sync);
        if (notifyClient) showRescheduleNotice(res.data.notice, clientName.split(" ")[0] ?? clientName);
        notify.success(`Remarcado para ${dayShort(slot.date)} às ${slot.time}`);
        if (res.data.linkCleared) notifyLinkCleared();
        onSettled?.();
        router.refresh();
      } finally {
        busy.current = false;
      }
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
        ) : cancelAsked ? (
          "Pediu para cancelar."
        ) : (
          "Pediu para remarcar e ainda não disse o dia."
        )}
      </p>
      {data?.messages?.length ? (
        <ul aria-label={`Mensagens de ${clientName}`} className="grid gap-1.5">
          {data.messages.map((m, i) => (
            <li key={i} className="max-w-[92%] justify-self-start rounded-2xl rounded-tl-md bg-white/70 px-3 py-2 text-sm">
              <p className="font-semibold">
                {m.phrase ? (
                  <>
                    {m.body.slice(0, m.phrase[0])}
                    <mark className="rounded bg-wait-bg px-0.5 font-bold text-wait">{m.body.slice(...m.phrase)}</mark>
                    {m.body.slice(m.phrase[1])}
                  </>
                ) : (
                  m.body
                )}
              </p>
              <p className="text-xs font-semibold text-muted">
                {new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(
                  new Date(m.at),
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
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
            const selected = picked?.date === o.date && picked?.time === o.time;
            const best = i === 0 && !!pref && !selected;
            const label = `Remarcar para ${dayShort(o.date)} às ${o.time}`;
            return (
              <button
                key={`${o.date}-${o.time}`}
                type="button"
                disabled={pending}
                onClick={() => setPicked(o)}
                aria-pressed={selected}
                aria-label={selected ? `${label} (selecionado)` : label}
                className={`grid min-h-16 rounded-2xl px-3 py-2 text-left text-fg ${selected ? "border-2 border-primary bg-soft" : `border-[1.5px] ${best ? "border-primary bg-soft" : "border-line bg-white"}`}`}
              >
                <span className="text-[13px] font-bold text-muted">{dayShort(o.date)}</span>
                <span className={`flex items-center gap-1.5 text-2xl font-bold tabular-nums ${best || selected ? "text-primary-text" : ""}`}>
                  {o.time}
                  {selected ? <Icon name="check" size={20} /> : null}
                </span>
                {selected ? <span className="text-[13px] font-bold text-primary-text">Selecionado</span> : null}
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
          confirmLabel="Remarcar"
          busy={pending}
          onConfirm={(notify) => move(picked, notify)}
          onBack={() => setPicked(null)}
        />
      ) : null}
    </div>
  );
}
