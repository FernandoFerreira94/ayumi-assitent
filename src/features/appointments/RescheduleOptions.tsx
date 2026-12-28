"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Conferencia } from "@/components/ui/Conferencia";
import { Icon } from "@/components/ui/Icon";
import { avisosDoExpediente, conferenciaDaMudanca } from "@/features/conferencia/texto";
import { formatDatePref } from "@/features/messaging/date-pref";
import type { OfferSendResult } from "@/features/reschedule-offers/send";
import { toInstant } from "@/lib/dates";
import type { ErrorCode } from "@/lib/errors";
import { useDevolverFoco } from "@/lib/use-devolver-foco";
import { loadRescheduleOptions, offerRescheduleSlots, rescheduleAppointment, type RescheduleOptionsData } from "./actions";
import { notifyLinkCleared } from "@/features/payments/link-cleared";
import { useGlass } from "@/features/glass/useGlass";
import { dayShort } from "./day-short";
import { RescheduleGlass } from "./RescheduleGlass";
import { ReservedAsk } from "./ReservedAsk";
import type { SlotOption } from "./reschedule-options";
import { showRescheduleNotice } from "./reschedule-notice";
import { warnSync } from "./sync-warning";

type Loaded = RescheduleOptionsData;

/** Erro de tela de cada motivo que impede o envio das opções. */
const ASK_ERRORS: Record<Exclude<OfferSendResult, "sent" | "queued_6h">, ErrorCode> = {
  no_whatsapp: "WHATSAPP_OFFLINE",
  opted_out: "CLIENT_OPTED_OUT",
  offline: "WHATSAPP_UNAVAILABLE",
  no_balance: "MESSAGES_EXHAUSTED",
  paused: "MESSAGES_PAUSED",
  invalid: "VALIDATION",
};

/** O horário ainda vai acontecer (só então há o que avisar à cliente). */
const isFuture = (o: { date: string; time: string }) => toInstant(o.date, o.time).getTime() > Date.now();

/** O dia e horário exatos que a cliente pediu, se estão livres. Só o dia (ou o período) não basta para aceitar direto. */
const askedSlot = (d: Loaded | null) => (d?.pref?.date && d.pref.time ? d.options.find((o) => o.exact) : undefined);

/**
 * Pedido de remarcar (link ou WhatsApp): mostra o que a cliente pediu e até 4 horários livres perto disso. O horário
 * pedido, se livre, já vem selecionado e o botão grande o aceita (fica confirmado, sem perguntar à cliente de novo).
 */
export function RescheduleOptions({
  id,
  clientName,
  servico,
  preco,
  noPhone = false,
  optedOut = false,
  onSettled,
  cancelAsked = false,
  current,
  inSheet = false,
  onKeep,
  keeping = false,
}: {
  id: string;
  clientName: string;
  /** Serviço e valor como o cartão mostra, para o resumo */
  servico: string;
  preco?: string;
  noPhone?: boolean;
  optedOut?: boolean;
  onSettled?: () => void;
  /** O pedido é de cancelar: o texto muda e os horários ficam como segunda opção */
  cancelAsked?: boolean;
  /** Dia e horário marcados hoje: o "antes" do resumo, e a vista em vidro mostra ao lado do pedido */
  current: { date: string; time: string };
  /** Dentro da folha do dia: a confirmação abre como folha aninhada */
  inSheet?: boolean;
  /** Só na vista em vidro: recusar o pedido e manter o horário (no tema atual o botão é do cartão) */
  onKeep?: () => void;
  keeping?: boolean;
}) {
  const glass = useGlass();
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  // Horários marcados (até 4): um só pode remarcar direto; um ou mais viram a pergunta à cliente
  const [sel, setSel] = useState<SlotOption[]>([]);
  // Resumo aberto: guarda o horário que estava na tela ao abrir
  const [seen, setSeen] = useState<{ date: string; time: string } | null>(null);
  const [custom, setCustom] = useState<SlotOption[]>([]);
  const [adding, setAdding] = useState(false);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const picked = seen && sel.length === 1 ? sel[0] : null;
  // Só o horário pedido marcado: ela já escolheu esse, então o botão grande aceita em vez de perguntar
  const asked = cancelAsked ? undefined : askedSlot(data);
  const accepting = !!asked && sel.length === 1 && sel[0].date === asked.date && sel[0].time === asked.time;
  // Ainda é a seleção que veio pronta: tocar em outro horário troca em vez de somar
  const [preset, setPreset] = useState(false);
  const isSel = (o: SlotOption) => sel.some((x) => x.date === o.date && x.time === o.time);
  const toggle = (o: SlotOption) => {
    setPreset(false);
    setSeen(null);
    setSel((cur) =>
      isSel(o)
        ? cur.filter((x) => x.date !== o.date || x.time !== o.time)
        : preset || (glass && accepting)
          ? [o]
          : cur.length < 4
            ? [...cur, o]
            : cur,
    );
  };
  const selectAsked = useCallback(
    (d: Loaded | null) => {
      const slot = cancelAsked ? undefined : askedSlot(d);
      // Com opções já enviadas, a vez é da resposta da cliente
      const first = slot && !d?.offer ? [slot] : [];
      setSel(first);
      setPreset(first.length > 0);
    },
    [cancelAsked],
  );
  const [reserved, setReserved] = useState<{
    id: string;
    slot: SlotOption;
    notifyClient: boolean;
    from: { date: string; time: string };
  } | null>(null);
  const [pending, start] = useTransition();

  const alive = useRef(true);
  const busy = useRef(false);

  const load = useCallback(() => {
    loadRescheduleOptions(id)
      .then((r) => {
        if (!alive.current) return;
        if (r.ok) {
          setData(r.data);
          selectAsked(r.data);
        } else setFailed(true);
      })
      .catch(() => alive.current && setFailed(true));
  }, [id, selectAsked]);

  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const foco = useDevolverFoco(!!picked);
  function openConfirm() {
    foco.guardar();
    setSeen(current);
  }

  function move(
    slot: SlotOption,
    from: { date: string; time: string },
    notifyClient: boolean,
    replace?: { reservedId: string; notifyClient: boolean },
  ) {
    // Toque duplo rápido: a segunda chamada entra antes do `pending` refletir na tela
    if (!data || busy.current) return;
    busy.current = true;
    start(async () => {
      try {
        const res = await rescheduleAppointment(
          id,
          slot.date,
          slot.time,
          data.durationMin,
          notifyClient,
          replace,
          false,
          undefined,
          toInstant(from.date, from.time).toISOString(),
        ).catch(() => null);
        setSel([]);
        setSeen(null);
        setReserved(null);
        if (!res || !res.ok) {
          // Alguém reservou esse horário depois da busca: pergunta se mantém ou cancela
          if (res && res.code === "SLOT_RESERVED" && res.reservedId) {
            setReserved({ id: res.reservedId, slot, notifyClient, from });
            return;
          }
          notify.error(res ? res.code : "NETWORK");
          // O horário saiu do lugar por fora: o cartão também está velho
          if (res?.code === "CHANGED") router.refresh();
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

  function ask() {
    if (busy.current || !sel.length) return;
    busy.current = true;
    start(async () => {
      try {
        const res = await offerRescheduleSlots({ id, slots: sel.map((o) => ({ date: o.date, time: o.time })) }).catch(
          () => null,
        );
        if (!res || !res.ok) {
          notify.error(res ? res.code : "NETWORK");
          return;
        }
        const r = res.data.result;
        if (r === "sent") notify.success("Opções enviadas ao cliente");
        else if (r === "queued_6h") notify.success("Opções guardadas: saem às 6h");
        else notify.error(ASK_ERRORS[r]);
        if (r === "sent" || r === "queued_6h") {
          setSel([]);
          setData(null);
          load();
        }
      } finally {
        busy.current = false;
      }
    });
  }

  function addSlot(o: SlotOption) {
    setCustom((c) => (c.some((x) => x.date === o.date && x.time === o.time) ? c : [...c, o]));
    if (!isSel(o)) toggle(o);
  }

  function addCustom() {
    if (!day || !time) return;
    addSlot({ date: day, time, exact: false });
    setAdding(false);
    setDay("");
    setTime("");
  }

  const pref = data?.pref ?? null;
  const askedBusy = !!(pref?.date && pref.time) && !data?.options.some((o) => o.exact);
  const options = data
    ? [...data.options, ...custom.filter((c) => !data.options.some((o) => o.date === c.date && o.time === c.time))]
    : [];
  const messages = data?.messages?.length ? (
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
) : null;
  const reservedAsk = (
    <ReservedAsk
      reservedId={reserved?.id ?? ""}
      open={!!reserved}
      onKeep={() => setReserved(null)}
      onReplace={(replaceNotify) =>
        reserved &&
        move(reserved.slot, reserved.from, reserved.notifyClient, {
          reservedId: reserved.id,
          notifyClient: replaceNotify,
        })
      }
    />
  );
  const resumo =
    picked && seen
      ? conferenciaDaMudanca({
          cliente: clientName,
          servico,
          preco,
          de: { ...seen, professional: data?.professional },
          para: { ...picked, professional: data?.professional },
          ...avisosDoExpediente(picked, data?.durationMin ?? 0, data?.week),
          podeAvisar: !noPhone && isFuture(picked),
          semTelefone: noPhone,
          optedOut,
        })
      : null;
  const conferencia = (
    <Conferencia
      open={!!resumo}
      nested={inSheet}
      titulo={resumo?.titulo ?? ""}
      linhas={resumo?.linhas}
      efeitos={resumo?.efeitos ?? []}
      caixa={resumo?.caixa}
      confirmar="Remarcar"
      ocupado={pending}
      ocupadoLabel="Remarcando…"
      onConfirm={(avisar) => picked && seen && move(picked, seen, avisar)}
      onBack={() => {
        foco.devolver();
        // A seleção fica: o botão que abriu continua na tela e recebe o foco de volta
        setSeen(null);
      }}
    />
  );
  const offer = data?.offer ? (
  <p className="rounded-xl bg-white/70 px-3 py-2 text-sm font-bold">
    {data.offer.status === "chosen" && data.offer.chosen ? (
      <>
        {clientName.split(" ")[0]} escolheu {dayShort(data.offer.chosen.date)} às {data.offer.chosen.time}.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => {
            const c = { ...data.offer!.chosen!, exact: false };
            setSel([c]);
            openConfirm();
          }}
        >
          Remarcar para este
        </button>
      </>
    ) : data.offer.status === "declined" ? (
      <>{clientName.split(" ")[0]} disse que nenhum desses horários serve. Escolha outros e mande de novo.</>
    ) : (
      <>
        Opções enviadas às{" "}
        {new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(
          new Date(data.offer.at),
        )}
        . Aguardando a resposta.
      </>
    )}
  </p>
) : null;

  if (glass) {
    return (
      <>
        <RescheduleGlass
          current={current}
          pref={pref}
          cancelAsked={cancelAsked}
          state={failed ? "failed" : data ? "ready" : "loading"}
          asked={asked}
          askedBusy={!!data && askedBusy}
          others={options.filter((o) => !asked || o.date !== asked.date || o.time !== asked.time)}
          sel={sel}
          accepting={accepting}
          pending={pending}
          keeping={keeping}
          live={inSheet}
          messages={messages}
          offer={offer}
          onAccept={() => {
            if (!asked) return;
            setSel([asked]);
            setPreset(true);
            openConfirm();
          }}
          onKeep={onKeep}
          onToggle={toggle}
          // O próprio horário pedido, digitado em "Outro", é aceitar: não entra como opção a perguntar
          onAdd={(o) => (asked && o.date === asked.date && o.time === asked.time ? setSel([asked]) : addSlot(o))}
          onAsk={ask}
          onDirect={openConfirm}
          onRetry={() => {
            setFailed(false);
            load();
          }}
        />
        {reservedAsk}
        {conferencia}
      </>
    );
  }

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
      {messages}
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
          {options.map((o, i) => {
            const selected = isSel(o);
            const best = i === 0 && !!pref && !selected;
            const label = `Remarcar para ${dayShort(o.date)} às ${o.time}`;
            return (
              <button
                key={`${o.date}-${o.time}`}
                type="button"
                disabled={pending}
                onClick={() => toggle(o)}
                aria-pressed={selected}
                aria-label={selected ? `${label} (selecionado)` : label}
                className={`grid min-h-16 rounded-2xl px-3 py-2 text-left text-fg ${selected ? "border-2 border-primary bg-soft" : `border-[1.5px] ${best ? "border-primary bg-soft" : "border-line bg-white"}`}`}
              >
                <span className="text-[13px] font-bold text-muted">{dayShort(o.date)}</span>
                <span className={`flex items-center gap-1.5 text-2xl font-bold tabular-nums ${best || selected ? "text-primary-text" : ""}`}>
                  {o.time}
                  {selected ? <Icon name="check" size={20} /> : null}
                </span>
                {selected ? (
                  <span className="text-[13px] font-bold text-primary-text">
                    {o === asked ? "Pedido pelo cliente" : "Selecionado"}
                  </span>
                ) : null}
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
      {reservedAsk}
      {offer}
      {data ? (
        adding ? (
          <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-white/70 p-2">
            <label className="grid text-xs font-bold text-muted">
              Dia
              <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="min-h-11 rounded-xl border border-line bg-white px-2 text-fg" />
            </label>
            <label className="grid text-xs font-bold text-muted">
              Horário
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="min-h-11 rounded-xl border border-line bg-white px-2 text-fg" />
            </label>
            <button type="button" onClick={addCustom} disabled={!day || !time} className="min-h-11 rounded-full bg-primary px-4 text-sm font-bold text-white disabled:opacity-60">
              Adicionar
            </button>
            <button type="button" onClick={() => setAdding(false)} className="min-h-11 rounded-full px-3 text-sm font-bold">
              Voltar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            disabled={sel.length >= 4}
            className="min-h-11 rounded-2xl border-[1.5px] border-dashed border-line bg-white/60 px-3 text-sm font-bold text-primary-text disabled:opacity-60"
          >
            + Escolher outro dia e horário
          </button>
        )
      ) : null}
      {accepting ? (
        <Botao
          type="button"
          disabled={pending}
          onClick={openConfirm}
          className="btn-tint flex min-h-12 items-center justify-center gap-1.5 rounded-full px-4 text-base font-bold disabled:opacity-60"
        >
          <Icon name="check" size={18} />
          Aceitar {dayShort(sel[0].date)} às {sel[0].time}
        </Botao>
      ) : sel.length ? (
        <div className="grid gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={ask}
            className="min-h-12 rounded-full bg-primary px-4 text-base font-bold text-white disabled:opacity-60"
          >
            Perguntar ao cliente ({sel.length} {sel.length === 1 ? "horário" : "horários"})
          </button>
          <Botao
            type="button"
            disabled={pending || sel.length !== 1}
            onClick={openConfirm}
            className="btn-glass min-h-12 rounded-full px-4 text-base font-bold disabled:opacity-60"
          >
            Remarcar direto
          </Botao>
        </div>
      ) : null}
      {conferencia}
    </div>
  );
}
