"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { todayStr } from "@/lib/dates";
import { scheduledLinkAction, sendDepositLinkNowAction, setDepositLinkAtAction } from "../charge-actions";
import { linkResentToast } from "../link-sent-text";
import { LINK_HOURS, linkDayLabel, linkOptions, linkWhenLabel } from "../link-schedule";
import { PayoutChip } from "./PayoutChip";

const chip =
  "escolha inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-bold tabular-nums transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary disabled:opacity-50";

/**
 * Cartão do horário: o link do sinal ainda não saiu, está agendado. Mostra "Link sai qua, 9/12 às 9:00" com
 * "Mandar agora" (manda já e limpa o agendamento) e "Mudar dia" (escolhe outro dia/hora, até a véspera do horário).
 * Sem link agendado, não mostra nada.
 */
export function ScheduledLinkRow({
  appointmentId,
  date,
  onChanged,
}: {
  appointmentId: string;
  /** Dia do horário (AAAA-MM-DD): o link sai no máximo na véspera */
  date: string;
  /** O link saiu: o cartão busca de novo o que depende dele (cobrança, selo) */
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [linkAt, setLinkAt] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [pickDay, setPickDay] = useState("");
  const [pickTime, setPickTime] = useState("");
  const [nowMs, setNowMs] = useState(0);
  const [pending, start] = useTransition();

  useEffect(() => {
    let gone = false;
    scheduledLinkAction(appointmentId)
      .then((r) => {
        if (!gone) setLinkAt(r?.linkAt ?? null);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [appointmentId]);

  const days = useMemo(() => (nowMs ? linkOptions(todayStr(new Date(nowMs)), date, nowMs) : []), [nowMs, date]);
  const hours = days.find((d) => d.day === pickDay)?.hours ?? [];

  if (!linkAt) return null;

  function openPicker() {
    const now = Date.now();
    const opts = linkOptions(todayStr(new Date(now)), date, now);
    const current = todayStr(new Date(linkAt!));
    const first = opts.find((o) => o.day === current) ?? opts[0];
    setNowMs(now);
    setPickDay(first?.day ?? "");
    setPickTime(first?.hours[0] ?? "");
    setEditing(true);
  }

  function sendNow() {
    start(async () => {
      const r = await sendDepositLinkNowAction(appointmentId).catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK", sendNow);
        return;
      }
      notify.success("Link enviado no WhatsApp", linkResentToast(r.data.expiresLabel));
      setLinkAt(null);
      onChanged?.();
      router.refresh();
    });
  }

  function save() {
    start(async () => {
      const r = await setDepositLinkAtAction(appointmentId, pickDay, pickTime).catch(() => null);
      if (!r?.ok) {
        // Saiu enquanto a tela estava aberta: some a linha, o cartão busca de novo
        if (r && r.code === "MESSAGE_JUST_SENT") {
          setLinkAt(null);
          setEditing(false);
          onChanged?.();
        }
        notify.error(r ? r.code : "NETWORK");
        return;
      }
      setLinkAt(r.data.linkAt);
      setEditing(false);
      notify.success("Novo dia para o link", `Sai ${linkWhenLabel(new Date(r.data.linkAt))}.`);
    });
  }

  return (
    <section
      aria-label="Link do sinal agendado"
      className="grid gap-2.5 rounded-2xl bg-wait-bg px-3 py-3 text-wait"
      aria-busy={pending}
    >
      <p className="flex items-center gap-2 text-sm font-bold" aria-live="polite">
        <Icon name="clock" size={18} />
        Link sai {linkWhenLabel(new Date(linkAt))}
      </p>
      {editing ? null : <PayoutChip onSoft />}
      {editing ? (
        <div className="grid gap-2 text-fg">
          {days.length ? (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Dia do link">
                {days.map(({ day, hours: hs }) => (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={pickDay === day}
                    onClick={() => {
                      setPickDay(day);
                      // Mantém a hora se ainda couber naquele dia; senão a primeira que cabe
                      setPickTime(hs.includes(pickTime as (typeof hs)[number]) ? pickTime : hs[0]!);
                    }}
                    className={chip}
                  >
                    {linkDayLabel(day)}
                  </button>
                ))}
              </div>
              <div className="flex gap-2" role="group" aria-label="Hora do link">
                {LINK_HOURS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    disabled={!hours.some((x) => x === h)}
                    aria-pressed={pickTime === h}
                    onClick={() => setPickTime(h)}
                    className={`${chip} flex-1`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm font-semibold">Não sobrou dia antes do horário. Use Mandar agora.</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Botao
              type="button"
              disabled={pending}
              onClick={() => setEditing(false)}
              className="btn-glass min-h-11 rounded-full px-4 font-bold disabled:opacity-60"
            >
              Cancelar
            </Botao>
            <Botao
              type="button"
              disabled={pending || !days.length || !pickDay || !pickTime}
              onClick={save}
              className="btn-tint min-h-11 rounded-full px-4 font-bold disabled:opacity-60"
            >
              {pending ? "Salvando…" : "Salvar"}
            </Botao>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Botao
            type="button"
            disabled={pending}
            onClick={sendNow}
            className="btn-tint flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60"
          >
            <Icon name="share" size={16} />
            {pending ? "Enviando…" : "Mandar agora"}
          </Botao>
          <Botao
            type="button"
            disabled={pending}
            onClick={openPicker}
            className="btn-glass flex min-h-11 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60"
          >
            <Icon name="calendar" size={16} />
            Mudar dia
          </Botao>
        </div>
      )}
    </section>
  );
}
