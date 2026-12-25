"use client";

import { lazy, Suspense, useState, type ReactNode } from "react";
import { Drawer } from "vaul";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { Vidro } from "@/components/ui/Vidro";
import { formatDatePref, type DatePref } from "@/features/messaging/date-pref";
import { todayStr } from "@/lib/dates";
import { NotifyAsk } from "./NotifyAsk";
import { dayShort } from "./day-short";
import type { SlotOption } from "./reschedule-options";

const GlassDateReel = lazy(() =>
  import("@/components/liquid-glass/glass-date-reel").then((m) => ({ default: m.GlassDateReel })),
);

const when = (o: { date: string; time: string }) => `${dayShort(o.date)} às ${o.time}`;

type Props = {
  /** Dia e horário marcados hoje */
  current: { date: string; time: string };
  pref: DatePref | null;
  cancelAsked: boolean;
  /** `loading` busca, `failed` não conseguiu, `ready` mostra os horários */
  state: "loading" | "failed" | "ready";
  /** O horário pedido, quando está livre */
  asked?: SlotOption;
  askedBusy: boolean;
  /** Outros horários livres (sem o pedido) */
  others: SlotOption[];
  sel: SlotOption[];
  accepting: boolean;
  pending: boolean;
  keeping: boolean;
  /** Folha do dia: motor de vidro. Lista de Pendências: o mesmo desenho só em CSS. */
  live: boolean;
  messages: ReactNode;
  offer: ReactNode;
  onAccept: () => void;
  /** Recusa o pedido e mantém o horário de hoje. Sem = não mostra (pedido de cancelar). */
  onKeep?: () => void;
  onToggle: (o: SlotOption) => void;
  onAdd: (o: SlotOption) => void;
  onAsk: () => void;
  onDirect: () => void;
  onRetry: () => void;
};

/** Pedido de remarcar em Liquid Glass (prancha aprovada em 24/12). As regras ficam em `RescheduleOptions`. */
export function RescheduleGlass(p: Props) {
  const [adding, setAdding] = useState(false);
  const host = p.live ? "" : undefined;
  const roxo = "vidro vidro-roxo min-h-13 w-full rounded-full px-4 text-[17px] font-bold disabled:opacity-60";
  const link = "min-h-11 rounded-full px-3 text-[15px] font-bold text-primary-text disabled:opacity-60";
  const isSel = (o: SlotOption) => p.sel.some((x) => x.date === o.date && x.time === o.time);
  const full = p.sel.length >= 4;

  return (
    <div className="grid grid-cols-1 gap-3">
      <section aria-label={p.cancelAsked ? "Pedido de cancelar" : "Pedido de remarcar"} className="pedido-vidro">
        <span className="justify-self-start rounded-full bg-wait-bg px-3 py-0.5 text-[13px] font-bold text-wait">
          {p.cancelAsked ? "Quer cancelar" : "Quer remarcar"}
        </span>
        <div className="pedido-par">
          <p className="grid leading-tight">
            <span className="text-sm font-semibold text-muted">Marcado</span>
            <b className="text-[26px] tabular-nums text-muted">{p.current.time}</b>
            <span className="text-sm font-semibold text-muted">{dayShort(p.current.date)}</span>
          </p>
          <span className="pedido-seta" aria-hidden="true">
            <Icon name="arrowRight" size={20} />
          </span>
          <p className="grid leading-tight">
            <span className="text-sm font-semibold text-muted">Pediu</span>
            {p.pref?.date && p.pref.time ? (
              <>
                <b className="text-[40px] leading-none tracking-tight tabular-nums text-primary-text">{p.pref.time}</b>
                <span className="text-sm font-semibold">{dayShort(p.pref.date)}</span>
              </>
            ) : (
              <b className="text-lg text-primary-text">
                {p.pref ? formatDatePref(p.pref) : p.cancelAsked ? "para cancelar" : "outro dia, sem dizer qual"}
              </b>
            )}
          </p>
        </div>
        {p.messages}
        {p.asked ? (
          <p className="flex items-center gap-1.5 text-sm font-bold text-ok">
            <Icon name="check" size={16} />
            Esse horário está livre
          </p>
        ) : p.askedBusy ? (
          <p className="text-sm font-bold text-wait">Esse horário está ocupado</p>
        ) : null}
        {p.offer}
        {p.asked && (p.accepting || !p.sel.length) ? (
          <button type="button" data-glass-host={host} disabled={p.pending} onClick={p.onAccept} className={roxo}>
            {p.live ? <Vidro roxo /> : null}
            <Icon name="check" size={20} />
            Aceitar {when(p.asked)}
          </button>
        ) : null}
        {p.onKeep ? (
          <button type="button" disabled={p.pending || p.keeping} onClick={p.onKeep} className={link}>
            {p.keeping ? "Salvando…" : `Manter ${when(p.current)}`}
          </button>
        ) : null}
      </section>

      <div className="grid gap-2.5 px-1">
        {p.state === "failed" ? (
          <div className="grid gap-2">
            <p className="text-sm font-semibold">Não deu para buscar horários livres.</p>
            <button type="button" onClick={p.onRetry} className="vidro vidro-claro min-h-11 rounded-full px-4 text-sm font-bold">
              Tentar de novo
            </button>
          </div>
        ) : p.state === "loading" ? (
          <div className="grid grid-cols-2 gap-2" aria-busy="true" aria-label="Buscando horários livres">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="h-11 animate-pulse rounded-full bg-soft" />
            ))}
          </div>
        ) : (
          <>
            <p className="font-bold">
              {p.asked ? "Ou proponha outro" : p.others.length ? "Horários livres" : "Sem horário livre perto desse dia"}
            </p>
            <div role="group" aria-label="Horários livres" className="grid grid-cols-2 gap-2">
              {p.others.map((o) => {
                const on = isSel(o);
                return (
                  <button
                    key={`${o.date}-${o.time}`}
                    type="button"
                    data-glass-host={host}
                    aria-pressed={on}
                    disabled={p.pending || (full && !on)}
                    onClick={() => p.onToggle(o)}
                    className={`vidro ${on ? "vidro-roxo" : "vidro-claro"} chip-hora`}
                  >
                    {p.live ? <Vidro roxo={on} /> : null}
                    {on ? <Icon name="check" size={15} /> : null}
                    <span>{dayShort(o.date)}</span>
                    <b className="tabular-nums">{o.time}</b>
                  </button>
                );
              })}
              <button
                type="button"
                data-glass-host={host}
                aria-expanded={adding}
                disabled={p.pending || full}
                onClick={() => setAdding((v) => !v)}
                className="vidro vidro-claro chip-hora"
              >
                {p.live ? <Vidro /> : null}
                <Icon name="plus" size={16} />
                Outro
              </button>
            </div>
            {adding && !full ? (
              <OtherSlot
                start={{ date: p.pref?.date ?? p.current.date, time: p.pref?.time ?? p.current.time }}
                onAdd={(o) => {
                  setAdding(false);
                  p.onAdd(o);
                }}
              />
            ) : null}
            {p.sel.length && !p.accepting ? (
              <button type="button" data-glass-host={host} disabled={p.pending} onClick={p.onAsk} className={roxo}>
                {p.live ? <Vidro roxo /> : null}
                <Icon name="chat" size={20} />
                Perguntar ao cliente ({p.sel.length})
              </button>
            ) : null}
            {p.sel.length === 1 && !p.accepting ? (
              <button type="button" disabled={p.pending} onClick={p.onDirect} className={link}>
                Remarcar direto
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/** "Outro": dia no calendário do aparelho e horário na roleta, de 5 em 5 minutos. */
function OtherSlot({ start, onAdd }: { start: { date: string; time: string }; onAdd: (o: SlotOption) => void }) {
  const today = todayStr();
  const [date, setDate] = useState(start.date < today ? today : start.date);
  const [time, setTime] = useState(start.time);
  return (
    <div className="grid gap-2.5 rounded-3xl bg-soft p-3">
      <label className="grid gap-1 text-[13px] font-bold text-muted">
        Dia
        <input
          type="date"
          value={date}
          min={today}
          onChange={(e) => setDate(e.target.value)}
          className="min-h-11 rounded-xl border border-line bg-white px-3 text-base text-fg"
        />
      </label>
      {/* A roleta gira com o dedo: sem isto, a folha viria junto */}
      <div data-vaul-no-drag="" className="grid gap-1 text-[13px] font-bold text-muted">
        <span>Horário</span>
        <Suspense fallback={<div className="h-[216px]" aria-busy="true" />}>
          <GlassDateReel
            mode="time"
            aria-label="Horário"
            className="roleta-vidro"
            defaultValue={start.time}
            minuteStep={5}
            hourCycle={24}
            locale="pt-BR"
            onValueChange={(v) => v && setTime(v.slice(0, 5))}
          />
        </Suspense>
      </div>
      <button
        type="button"
        disabled={!date || date < today}
        onClick={() => onAdd({ date, time, exact: false })}
        className="btn-tint min-h-11 rounded-full px-4 text-base font-bold disabled:opacity-60"
      >
        Adicionar
      </button>
    </div>
  );
}

/** Confirmação de remarcar em folha, por cima do cartão. */
export function RescheduleConfirm({
  slot,
  nested,
  busy,
  onConfirm,
  onBack,
}: {
  slot: SlotOption | null;
  nested: boolean;
  busy: boolean;
  onConfirm: (notify: boolean) => void;
  onBack: () => void;
}) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  return (
    <Root direction={side} repositionInputs={false} open={!!slot} onOpenChange={(o) => !o && !busy && onBack()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          aria-describedby={undefined}
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
            "sheet z-60",
          )}
        >
          <SidePanelClose />
          <Drawer.Title className="sr-only">Confirmar o novo horário</Drawer.Title>
          {slot ? (
            <NotifyAsk
              title={`Remarcar para ${when(slot)}?`}
              confirmLabel="Remarcar"
              busy={busy}
              onConfirm={onConfirm}
              onBack={onBack}
            />
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
