"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { IconTile } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { MARKETING_MESSAGE_CENTS } from "@/features/messaging/costs";
import { Sheet } from "@/features/whatsapp/Sheet";
import { saveBirthdayAutoSend, saveBirthdayOffer, saveProfileLink } from "./birthday-actions";
import { DEFAULT_OFFER_PCT, OFFER_DAYS, OFFER_PCT, parseOffer } from "./birthday-gift-rules";
import { fieldClass } from "./ContactFields";

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Ajustes > Mensagens > grupo "Aniversário": o presente de desconto que acompanha o parabéns. Ligado, o parabéns
 * (aberto pela dona) cita o desconto e o próximo agendamento da cliente ganha o % até o fim da validade.
 * A chave "Parabéns automático" manda o parabéns sozinho às 9h (desligada por padrão).
 */
export function BirthdayOfferCard({
  pct,
  days,
  autoSend,
  profileLink,
  cost,
}: {
  pct: number | null;
  days: number;
  autoSend: boolean;
  profileLink: boolean;
  /** WhatsApp oficial: o parabéns é cobrado pela Meta, então ligar pede confirmação. Nulo = liga direto. */
  cost?: { monthLabel: string; count: number } | null;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [on, setOn] = useState(pct !== null);
  const [pctRaw, setPctRaw] = useState(String(pct ?? DEFAULT_OFFER_PCT));
  const [daysRaw, setDaysRaw] = useState(String(days));
  const [pending, start] = useTransition();
  const [auto, setAuto] = useState(autoSend);
  const [link, setLink] = useState(profileLink);
  const valid = parseOffer(pctRaw, daysRaw) !== null;
  const dirty = on !== (pct !== null) || (on && (pctRaw !== String(pct) || daysRaw !== String(days)));

  function save(next = on) {
    start(async () => {
      const res = await saveBirthdayOffer({ on: next, pct: pctRaw, days: daysRaw }).catch(() => null);
      if (!res?.ok) {
        setOn(!next);
        notify.error(res && !res.ok ? res.code : "UNKNOWN", () => save(next));
        return;
      }
      notify.success(next ? "Presente de aniversário salvo" : "Presente de aniversário desligado");
      router.refresh();
    });
  }

  function saveAuto(next: boolean) {
    setAuto(next);
    start(async () => {
      const res = await saveBirthdayAutoSend({ on: next }).catch(() => null);
      if (!res?.ok) {
        setAuto(!next);
        notify.error(res && !res.ok ? res.code : "UNKNOWN", () => saveAuto(next));
        return;
      }
      notify.success(next ? "Parabéns automático ligado" : "Parabéns automático desligado");
      router.refresh();
    });
  }

  function saveLink(next: boolean) {
    setLink(next);
    start(async () => {
      const res = await saveProfileLink({ on: next }).catch(() => null);
      if (!res?.ok) {
        setLink(!next);
        notify.error(res && !res.ok ? res.code : "UNKNOWN", () => saveLink(next));
        return;
      }
      notify.success(next ? "Pedido de aniversário ligado" : "Pedido de aniversário desligado");
      router.refresh();
    });
  }

  return (
    <section aria-label="Aniversário" className="glass min-w-0 overflow-hidden rounded-[1.75rem]">
      <header className="flex items-center gap-3 px-4 pb-2 pt-3">
        <IconTile name="sparkles" tint="pink" />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Aniversário</h2>
          <p className="text-xs font-semibold text-muted">Um presente junto com o parabéns</p>
        </div>
      </header>
      <div className="grid gap-3 border-t border-line px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-bold">Parabéns automático</p>
            <p className="text-sm font-semibold text-muted">
              {auto ? "Às 9h o WhatsApp manda o parabéns sozinho." : "Você manda o parabéns quando quiser."}
            </p>
          </div>
          <Switch
            checked={auto}
            busy={pending}
            onChange={(next) => (next && cost ? setAsking(true) : saveAuto(next))}
            label="Parabéns automático"
          />
        </div>
        {cost ? (
          <Sheet
            open={asking}
            title="Ligar mensagem de aniversário?"
            onClose={() => setAsking(false)}
            actions={
              <>
                <Botao
                  type="button"
                  className="btn-tint min-h-13 rounded-full px-5 font-bold"
                  onClick={() => {
                    setAsking(false);
                    saveAuto(true);
                  }}
                >
                  Ligar aniversário
                </Botao>
                <button type="button" className="min-h-11 rounded-full px-5 font-bold text-primary-text" onClick={() => setAsking(false)}>
                  Deixar desligado
                </button>
              </>
            }
          >
            <p>
              A Meta trata esta mensagem como promoção e cobra mais caro: cerca de{" "}
              <strong>{money(MARKETING_MESSAGE_CENTS)} por cliente</strong>.
            </p>
            {cost.count > 0 ? (
              <p className="text-muted">
                Você tem {cost.count} {cost.count === 1 ? "aniversariante" : "aniversariantes"} em {cost.monthLabel}, cerca de{" "}
                {money(cost.count * MARKETING_MESSAGE_CENTS)}.
              </p>
            ) : null}
          </Sheet>
        ) : null}
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="min-w-0">
            <p className="font-bold">Pedir o aniversário no 1º agendamento</p>
            <p className="text-sm font-semibold text-muted">
              {link
                ? "A 1ª mensagem leva um link para o cliente informar o aniversário."
                : "O aniversário só entra quando você cadastra."}
            </p>
          </div>
          <Switch checked={link} busy={pending} onChange={saveLink} label="Pedir o aniversário no 1º agendamento" />
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="min-w-0">
            <p className="font-bold">Desconto no próximo serviço</p>
            <p className="text-sm font-semibold text-muted">
              {on ? "O parabéns avisa e o agendamento já mostra o desconto." : "O parabéns vai sem desconto."}
            </p>
          </div>
          <Switch
            checked={on}
            busy={pending && !on}
            onChange={(next) => {
              setOn(next);
              // Desligar salva na hora; ligar espera os números (já vêm preenchidos) e o Salvar
              if (!next) save(false);
            }}
            label="Desconto de aniversário"
          />
        </div>
        {on ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm font-bold">
                Desconto (%)
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  value={pctRaw}
                  onChange={(e) => setPctRaw(e.target.value.replace(/\D/g, "").slice(0, 2))}
                  className={fieldClass}
                  aria-invalid={parseOffer(pctRaw, daysRaw) === null && !!pctRaw}
                />
                <span className="text-xs font-semibold text-muted">
                  De {OFFER_PCT.min} a {OFFER_PCT.max}
                </span>
              </label>
              <label className="grid gap-1 text-sm font-bold">
                Vale por (dias)
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  value={daysRaw}
                  onChange={(e) => setDaysRaw(e.target.value.replace(/\D/g, "").slice(0, 2))}
                  className={fieldClass}
                  aria-invalid={parseOffer(pctRaw, daysRaw) === null && !!daysRaw}
                />
                <span className="text-xs font-semibold text-muted">
                  De {OFFER_DAYS.min} a {OFFER_DAYS.max}
                </span>
              </label>
            </div>
            <p className="text-sm font-semibold text-muted">
              Vale 1 vez por ano, não soma com promoção, pacote nem desconto digitado, e cancelar o horário devolve o
              presente.
            </p>
            <SubmitButton type="button" pending={pending} pendingLabel="Salvando…" disabled={!valid || !dirty} onClick={() => save()}>
              Salvar
            </SubmitButton>
          </>
        ) : null}
      </div>
    </section>
  );
}
