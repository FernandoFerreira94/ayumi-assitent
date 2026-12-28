"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CampoDia } from "@/components/ui/CampoDia";
import { Botao } from "@/components/ui/Botao";
import { RoletaHora, type RoletaRef } from "@/components/ui/RoletaHora";
import { useGlass } from "@/features/glass/useGlass";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import type { PackageCard } from "@/features/wallet/ClientWallet";
import { todayStr } from "@/lib/dates";
import { weekdayOf } from "@/features/hours/slots";
import { loadClientFixedSlot, resolveMissAction, type ClientFixedSlot } from "./actions";
import { choiceChip, dayMonth, usePreview, WEEK_SHORT } from "./FixedSlotForm";
import { EndFixedSheet, FixedSlotSheet, PackageScheduleSheet } from "./FixedSheets";

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const WHY = { busy: "Ocupado", blocked: "Bloqueado na agenda", closed: "Fora do expediente" };

/**
 * "Horário fixo" na ficha do cliente. Sem horário fixo e com pacote em uso, o botão "Agendar sessões do pacote"; sem nada disso,
 * não aparece.
 */
export function ClientFixedCard({
  clientId,
  packages,
  nested,
  openMisses = false,
  version,
  onChanged,
}: {
  clientId: string;
  packages: PackageCard;
  nested: boolean;
  /** vindo do aviso (`?fixo=1`): os dias não marcados já abertos */
  openMisses?: boolean;
  /** muda quando a ficha é recarregada (ex.: renovou o pacote): busca de novo */
  version: unknown;
  onChanged: () => void;
}) {
  const [slot, setSlot] = useState<ClientFixedSlot | null>();
  const [reload, setReload] = useState(0);
  const [sheet, setSheet] = useState<"create" | "edit" | "end" | null>(null);
  const [showMisses, setShowMisses] = useState(openMisses);
  const self = useRef<HTMLElement>(null);

  useEffect(() => {
    let alive = true;
    loadClientFixedSlot(clientId)
      .catch(() => null)
      .then((r) => {
        // Falhou: o resto da ficha continua; o card só não aparece
        if (alive && r?.ok) setSlot(r.data);
      });
    return () => {
      alive = false;
    };
  }, [clientId, version, reload]);

  const found = !!slot;
  useEffect(() => {
    if (openMisses && found) self.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [openMisses, found]);

  const done = () => {
    setReload((n) => n + 1);
    onChanged();
  };
  const sheetProps = { nested, open: true, onOpenChange: (o: boolean) => !o && setSheet(null) };

  if (slot === undefined) return null;

  if (!slot) {
    const pkg = packages.find((p) => (p.available ?? p.left) > 0 && p.services?.length);
    if (!pkg) return null;
    return (
      <>
        <Botao
          type="button"
          onClick={() => setSheet("create")}
          className="btn-tint flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold"
        >
          <Icon name="calendar" size={16} />
          Agendar sessões do pacote
        </Botao>
        {sheet === "create" ? (
          <PackageScheduleSheet
            clientId={clientId}
            pkg={{
              id: pkg.id,
              services: pkg.services!,
              used: pkg.total - (pkg.available ?? pkg.left),
              total: pkg.total,
            }}
            onDone={done}
            {...sheetProps}
          />
        ) : null}
      </>
    );
  }

  const label = slot.label.charAt(0).toUpperCase() + slot.label.slice(1);
  // "Toda sexta, 18:00" → "Toda sexta": o horário vai ao lado, com o relógio
  const dayPart = label.replace(`, ${slot.rule.time}`, "");
  const next = slot.next ? todayStr(new Date(slot.next)) : null;
  const stat = "rounded-2xl bg-surface px-3 py-2";
  const caption = "block text-[11px] font-bold uppercase text-muted";

  return (
    <section ref={self} aria-label="Horário fixo" className="glass grid gap-2 rounded-2xl px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-on-primary">
          <Icon name="refresh" size={18} />
        </span>
        <p className="min-w-0 flex-1">
          <span className="block font-bold">Horário fixo</span>
          <span className="flex flex-wrap items-center gap-x-3 text-sm font-semibold text-muted">
            <span className="inline-flex items-center gap-1">
              <Icon name="calendar" size={14} className="text-primary-text" />
              {dayPart}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Icon name="clock" size={14} className="text-primary-text" />
              {slot.rule.time}
            </span>
            <span>{slot.serviceName}</span>
          </span>
        </p>
        <button
          type="button"
          onClick={() => setSheet("edit")}
          className="min-h-11 px-1 text-sm font-bold text-primary-text"
        >
          Editar
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {slot.total ? (
          <p className={stat}>
            <span className={caption}>Pacote</span>
            <b className="text-lg tabular-nums">
              {slot.done} de {slot.total}
            </b>
            <span className="block text-xs font-semibold text-muted">
              {slot.marked ? `feitas · ${slot.marked} ${slot.marked === 1 ? "marcada" : "marcadas"}` : "feitas"}
            </span>
          </p>
        ) : null}
        <p className={stat}>
          <span className={caption}>Próxima</span>
          <b className="text-lg tabular-nums">{next ? dayMonth(next) : "—"}</b>
          <span className="block text-xs font-semibold text-muted">
            {next ? WEEKDAYS[weekdayOf(next)] : "nenhuma marcada"}
          </span>
        </p>
      </div>
      {slot.misses.length ? (
        <>
          <button
            data-ajuda=""
            type="button"
            aria-expanded={showMisses}
            onClick={() => setShowMisses((v) => !v)}
            className="flex min-h-11 items-center gap-2 rounded-2xl bg-wait-bg px-3 text-left text-sm font-bold text-wait"
          >
            <Icon name="alert" size={16} />
            <span className="flex-1">
              {slot.misses.length} {slot.misses.length === 1 ? "dia não marcado" : "dias não marcados"}
            </span>
            {showMisses ? "Fechar" : "Ver"}
          </button>
          {showMisses ? (
            <ul className="grid gap-2">
              {slot.misses.map((m) => (
                <Miss key={m.id} clientId={clientId} slot={slot} miss={m} onDone={done} />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      <button type="button" onClick={() => setSheet("end")} className="min-h-11 text-sm font-bold text-fail">
        Encerrar horário fixo
      </button>
      {sheet === "edit" ? <FixedSlotSheet clientId={clientId} slot={slot} onDone={done} {...sheetProps} /> : null}
      {sheet === "end" ? <EndFixedSheet slot={slot} onDone={done} {...sheetProps} /> : null}
    </section>
  );
}

/** Um dia que o robô não marcou: escolher outro (com sugestões) ou pular. */
function Miss({
  clientId,
  slot,
  miss,
  onDone,
}: {
  clientId: string;
  slot: ClientFixedSlot;
  miss: ClientFixedSlot["misses"][number];
  onDone: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const [pending, start] = useTransition();

  function resolve(action: "skip" | { date: string; time: string }) {
    start(async () => {
      const r = await resolveMissAction({ missId: miss.id, action }).catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK");
        return;
      }
      notify.success(action === "skip" ? "Dia pulado" : "Horário marcado");
      onDone();
    });
  }

  return (
    <li className="grid gap-2 rounded-2xl bg-surface px-3 py-2">
      <p className="text-sm font-bold">
        {WEEK_SHORT[weekdayOf(miss.onDate)]} {dayMonth(miss.onDate)} · {slot.rule.time}
        <span className="block text-xs font-semibold text-muted">{WHY[miss.reason]}</span>
      </p>
      {picking ? (
        <Pick clientId={clientId} slot={slot} onDate={miss.onDate} pending={pending} onPick={resolve} />
      ) : null}
      <div className="flex gap-2">
        {picking ? null : (
          <Botao
            type="button"
            onClick={() => setPicking(true)}
            className="btn-tint min-h-11 rounded-full px-4 text-sm font-bold"
          >
            Escolher outro
          </Botao>
        )}
        <Botao
          type="button"
          onClick={() => resolve("skip")}
          disabled={pending}
          className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold"
        >
          Pular
        </Botao>
      </div>
    </li>
  );
}

function Pick({
  clientId,
  slot,
  onDate,
  pending,
  onPick,
}: {
  clientId: string;
  slot: ClientFixedSlot;
  onDate: string;
  pending: boolean;
  onPick: (at: { date: string; time: string }) => void;
}) {
  const [date, setDate] = useState(onDate);
  const [time, setTime] = useState(slot.rule.time);
  const glass = useGlass();
  const roleta = useRef<RoletaRef>(null);
  const { rows } = usePreview({
    clientId,
    serviceIds: slot.serviceIds,
    dates: [{ date: onDate, time: slot.rule.time }],
  });
  const field = "min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-3 text-base font-bold";
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sugestões">
        {rows?.[0]?.suggestions.map((s) => {
          const [a, b] = s.split(" ");
          const at = b ? { date: a!, time: b } : { date: onDate, time: a! };
          return (
            <button key={s} type="button" disabled={pending} onClick={() => onPick(at)} className={choiceChip}>
              {at.date === onDate ? at.time : `${WEEK_SHORT[weekdayOf(at.date)]} ${dayMonth(at.date)}`}
            </button>
          );
        })}
      </div>
      <div className={`flex gap-2 ${glass ? "flex-wrap gap-y-0" : ""}`}>
        <CampoDia ariaLabel="Nova data" value={date} min={todayStr()} onChange={(d) => d && setDate(d)} className={field} />
        {glass ? null : (
          <input
            type="time"
            aria-label="Novo horário"
            value={time}
            onChange={(e) => e.target.value && setTime(e.target.value.slice(0, 5))}
            className={field}
          />
        )}
      </div>
      {glass ? <RoletaHora ref={roleta} inicio={slot.rule.time} /> : null}
      <Botao
        type="button"
        onClick={async () => onPick({ date, time: (await roleta.current?.horario()) ?? time })}
        disabled={pending}
        className="btn-tint min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-60"
      >
        Marcar
      </Botao>
    </div>
  );
}
