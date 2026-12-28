"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { maskMoney, parseMoney } from "@/lib/money";
import { useGlass } from "@/features/glass/useGlass";
import { payoutNeedsSetup } from "@/features/payments/payout";
import { PayoutChip, usePayout } from "@/features/payments/ui/PayoutChip";
import { Folha } from "./online/sheets";
import { approveInfoAction, approvePublicBookingAction, type ApproveInfo } from "./actions";
import type { ApprovePay } from "./approval";
import { Choice as GlassChoice, LinkButton, LinkField, LinkGlassProvider } from "./LinkGlass";

type Choice = "none" | "deposit" | "full";

const centsToMask = (cents: number) => maskMoney(String(cents));

/**
 * Folha do Aprovar do sino ("Espera meu ok"): escolhe sem pagamento, sinal ou valor total. Com sinal ou total mostra
 * por onde a cobrança sai (`PayoutChip`). Recusar continua direto, pelo rodapé.
 */
export function ApproveSheet({
  appointmentId,
  open,
  onOpenChange,
  onApproved,
  onRefuse,
}: {
  appointmentId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApproved: (messaged: boolean) => void;
  onRefuse: () => void;
}) {
  const side = useSheetSide();
  const [info, setInfo] = useState<ApproveInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [choice, setChoice] = useState<Choice>("none");
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const payout = usePayout(!open);
  const glass = useGlass();

  useEffect(() => {
    if (!open || !appointmentId) return;
    let live = true;
    void Promise.resolve().then(() => {
      setInfo(null);
      setLoaded(false);
      setChoice("none");
      setBusy(false);
    });
    void approveInfoAction(appointmentId)
      .catch(() => null)
      .then((r) => {
        if (!live) return;
        setInfo(r);
        setRaw(r ? centsToMask(r.suggestedDepositCents > 0 ? r.suggestedDepositCents : r.priceCents) : "");
        setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [open, appointmentId]);

  const payOff = !!payout && payoutNeedsSetup(payout);
  const depositCents = parseMoney(raw);
  const depositOk = depositCents !== null && depositCents >= 1 && !!info && depositCents <= info.priceCents;
  const canApprove = !!info && !busy && (choice === "none" || (!payOff && (choice === "full" ? info.priceCents >= 1 : depositOk)));

  async function approve() {
    if (!info || !appointmentId || !canApprove) return;
    const pay: ApprovePay =
      choice === "deposit" ? { kind: "deposit", cents: depositCents! } : choice === "full" ? { kind: "full" } : { kind: "none" };
    setBusy(true);
    const res = await approvePublicBookingAction(appointmentId, pay).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) return notify.error(res && !res.ok ? res.code : "NETWORK");
    onOpenChange(false);
    onApproved(res.data.messaged);
  }

  const recusar = () => {
    onOpenChange(false);
    onRefuse();
  };

  if (glass)
    return (
      <LinkGlassProvider value>
        <Folha
          aberta={open}
          fecha={() => !busy && onOpenChange(false)}
          titulo={info ? `${info.client} quer marcar` : "Pedido pelo link"}
          rodape={
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2">
              <LinkButton data-ajuda="recusar-pedido" glass="min-h-13" disabled={busy} onClick={recusar}>
                Recusar
              </LinkButton>
              <LinkButton tone="primary" glass="min-h-13" disabled={!canApprove} aria-busy={busy} onClick={() => void approve()}>
                {busy ? <span className="spin" aria-hidden="true" /> : null}
                <span>{busy ? "Aprovando…" : choice === "none" ? "Aprovar" : "Aprovar e cobrar"}</span>
              </LinkButton>
            </div>
          }
        >
          {!loaded ? (
            <p className="flex items-center gap-2 py-4 font-semibold text-muted" role="status">
              <span className="spin" aria-hidden="true" /> Carregando…
            </p>
          ) : !info ? (
            <p className="py-4 font-semibold text-muted">Esse pedido já foi decidido.</p>
          ) : (
            <>
              <div className="ao-aviso">
                <p className="text-lg font-bold">{info.dayLabel}</p>
                <p className="font-semibold text-muted">
                  {info.service} · {formatBRL(info.priceCents)}
                </p>
              </div>
              <p className="font-bold">Cobrar antes?</p>
              <GlassChoice
                label="Cobrar antes?"
                value={choice}
                onPick={(v) => !busy && setChoice(v)}
                options={[
                  { value: "none", label: "Não" },
                  { value: "deposit", label: "Sinal", disabled: payOff },
                  { value: "full", label: "Tudo", disabled: payOff },
                ]}
              />
              {choice === "deposit" ? (
                <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5 font-bold">
                  Valor do sinal
                  <LinkField
                    inputMode="numeric"
                    autoComplete="off"
                    value={raw ? `R$ ${raw}` : ""}
                    onChange={(e) => setRaw(maskMoney(e.target.value))}
                    placeholder="R$ 0,00"
                    aria-label="Valor do sinal em reais"
                    aria-invalid={!depositOk}
                  />
                </label>
              ) : null}
              {choice === "deposit" && !depositOk ? (
                <p className="text-sm font-semibold text-fail" role="alert">
                  Informe um sinal de R$ 0,01 até {formatBRL(info.priceCents)}.
                </p>
              ) : null}
              {choice !== "none" || payOff ? <PayoutChip payout={payout} /> : null}
            </>
          )}
        </Folha>
      </LinkGlassProvider>
    );

  const options: { value: Choice; title: string; hint?: string; amount?: string }[] = info
    ? [
        { value: "none", title: "Não pedir", hint: "Paga no atendimento" },
        { value: "deposit", title: "Sinal", hint: "Valor do serviço, dá para mudar" },
        { value: "full", title: "Valor total", amount: formatBRL(info.priceCents) },
      ]
    : [];

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={(next) => !busy && onOpenChange(next)} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[90dvh] max-w-[520px] rounded-t-3xl outline-none",
            "sheet z-60 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 md:px-0">
            <Drawer.Title className="flex items-center gap-3 text-xl font-bold">
              <IconTile name="bell" tint="orange" />
              Pedido pelo link
            </Drawer.Title>
            <Drawer.Description className="sr-only">Aprovar o pedido e escolher se pede sinal, valor total ou nenhum pagamento</Drawer.Description>

            {!loaded ? (
              <p className="flex items-center gap-2 py-6 font-semibold text-muted" role="status">
                <span className="spin" aria-hidden="true" /> Carregando…
              </p>
            ) : !info ? (
              <p className="py-6 font-semibold text-muted">Esse pedido já foi decidido.</p>
            ) : (
              <>
                <p className="pt-2 text-sm font-semibold text-muted">
                  <b className="text-fg">{info.client}</b> · {info.service} · {info.whenLabel} · {formatBRL(info.priceCents)}
                </p>
                <p className="pb-2 pt-4 text-sm font-bold">Pedir pagamento?</p>
                <div role="radiogroup" aria-label="Pedir pagamento" className="grid gap-2">
                  {options.map((o) => {
                    const disabled = o.value !== "none" && payOff;
                    const on = choice === o.value;
                    return (
                      <div key={o.value} className={`rounded-2xl border ${on ? "border-primary bg-soft" : "border-line bg-surface"} ${disabled ? "opacity-50" : ""}`}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={on}
                          disabled={disabled || busy}
                          onClick={() => setChoice(o.value)}
                          className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
                        >
                          <span
                            aria-hidden="true"
                            className={`grid size-5 shrink-0 place-content-center rounded-full border-2 ${on ? "border-primary" : "border-line"}`}
                          >
                            {on ? <span className="size-2.5 rounded-full bg-primary" /> : null}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-bold">{o.title}</span>
                            {o.hint ? <span className="block text-sm font-semibold text-muted">{o.hint}</span> : null}
                          </span>
                          {o.amount ? <span className="font-bold tabular-nums">{o.amount}</span> : null}
                        </button>
                        {o.value === "deposit" && on ? (
                          <label className="flex items-center gap-2 px-4 pb-3 text-sm font-bold">
                            <span className="sr-only">Valor do sinal em reais</span>
                            <span className="flex min-h-12 flex-1 items-center gap-1 rounded-2xl border border-line bg-surface px-4 focus-within:border-primary">
                              <span aria-hidden="true" className="font-semibold text-muted">
                                R$
                              </span>
                              <input
                                inputMode="numeric"
                                autoComplete="off"
                                value={raw}
                                onChange={(e) => setRaw(maskMoney(e.target.value))}
                                placeholder="0,00"
                                aria-label="Valor do sinal em reais"
                                aria-invalid={!depositOk}
                                className="min-w-0 flex-1 bg-transparent text-base font-bold tabular-nums outline-none"
                              />
                            </span>
                          </label>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                {choice === "deposit" && !depositOk ? (
                  <p className="pt-2 text-sm font-semibold text-fail" role="alert">
                    Informe um sinal de R$ 0,01 até {formatBRL(info.priceCents)}.
                  </p>
                ) : null}
                {choice !== "none" || payOff ? (
                  <div className="pt-3">
                    <PayoutChip payout={payout} />
                  </div>
                ) : null}
              </>
            )}
          </div>
          <div className="flex gap-2 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 md:px-0">
            <Botao
              data-ajuda="recusar-pedido"
              type="button"
              disabled={busy}
              onClick={() => {
                onOpenChange(false);
                onRefuse();
              }}
              className="btn-glass flex min-h-11 flex-1 items-center justify-center rounded-full px-4 text-sm font-bold disabled:opacity-60"
            >
              Recusar
            </Botao>
            <Botao
              type="button"
              disabled={!canApprove}
              aria-busy={busy}
              onClick={() => void approve()}
              className="btn-tint flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-60"
            >
              {busy ? <span className="spin" aria-hidden="true" /> : null}
              {busy ? "Aprovando…" : "Aprovar"}
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
