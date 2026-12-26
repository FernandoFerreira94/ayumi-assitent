"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { initials } from "@/components/nav/AppMenu";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon, IconTile, TileTitle } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { agoText } from "@/features/notifications/core";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { maskMoney, parseMoney } from "@/lib/money";
import { firstName } from "@/lib/names";
import { offerDraftAction, offerWaitlistSlotAction } from "./actions";
import type { OfferStage } from "./answer-rules";
import { openingLabel } from "./rules";

export type OfferEntry = { id: string; clientName: string; days: number; clientId?: string; chatText?: string };
type Draft = { service: string; depositDefaultOn: boolean; suggestedDepositCents: number; preview: string };

const centsToMask = (cents: number) => maskMoney(String(cents));
const READ_COPY: Partial<Record<OfferStage, string>> = {
  offered: "Esperando a resposta pelo WhatsApp.",
  declined: "Recusou este horário. Perguntei se quer continuar na lista.",
  ask_day: "Perguntei qual dia fica melhor.",
};
const waitedText = (days: number) => (days <= 0 ? "entrou hoje na lista" : days === 1 ? "na lista há 1 dia" : `na lista há ${days} dias`);

/**
 * Folha "Oferecer a vaga": a dona confere para quem vai, se pede sinal e o texto, e o sistema manda a oferta pelo
 * WhatsApp. Com `offer` (a 1ª da fila já recebeu e espera resposta) abre em leitura, com "Oferecer a outra pessoa"
 * quando há mais gente na fila. Abre por cima do sino, por isso `nested` quando houver outra folha embaixo.
 */
export function OfferSheet({
  open,
  onOpenChange,
  entries,
  date,
  time,
  offer = null,
  onSent,
  onOpenWhatsApp,
  nested = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: OfferEntry[];
  date: string;
  time: string;
  /** Oferta já enviada à 1ª da fila (etapa e quando, ISO). */
  offer?: { stage: OfferStage; at: string } | null;
  onSent: () => void;
  /** "Abrir no meu WhatsApp": conversa com a pessoa escolhida e o convite pronto. */
  onOpenWhatsApp?: (entry: OfferEntry) => void;
  nested?: boolean;
}) {
  const side = useSheetSide();
  const reading = offer !== null;
  const [mode, setMode] = useState<"view" | "compose">(reading ? "view" : "compose");
  // Em leitura a 1ª já recebeu: "outra pessoa" oferece a quem vem depois
  const candidates = mode === "compose" && reading ? entries.slice(1) : entries;
  const [pickedId, setPickedId] = useState(candidates[0]?.id ?? "");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(false);
  const [deposit, setDeposit] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  const [attempt, setAttempt] = useState(0);
  const seq = useRef(0);

  // Reabriu ou a oferta mudou (enviada, nova resposta): volta ao modo certo, sem herdar a pessoa da vez anterior
  const resetKey = `${open}|${offer?.stage ?? ""}|${offer?.at ?? ""}`;
  const [seenKey, setSeenKey] = useState(resetKey);
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setMode(reading ? "view" : "compose");
    setPickedId((reading ? entries.slice(1) : entries)[0]?.id ?? entries[0]?.id ?? "");
    setDraft(null);
    setError(null);
  }

  const picked = candidates.find((e) => e.id === pickedId) ?? candidates[0];
  const composing = mode === "compose";

  useEffect(() => {
    if (!open || !composing || !picked) return;
    const mine = ++seq.current;
    // Carrega o rascunho da pessoa escolhida (uma resposta atrasada de outra escolha é descartada)
    void Promise.resolve().then(async () => {
      setLoading(true);
      setError(null);
      const res = await offerDraftAction({ entryId: picked.id, date, time }).catch(() => null);
      if (mine !== seq.current) return;
      setLoading(false);
      if (!res?.ok) {
        setDraft(null);
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      setDraft(res.data);
      setDeposit(res.data.depositDefaultOn);
      setAmount(centsToMask(res.data.suggestedDepositCents));
    });
  }, [open, composing, picked?.id, date, time, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  function reset() {
    setMode(reading ? "view" : "compose");
    setPickedId((reading ? entries.slice(1) : entries)[0]?.id ?? entries[0]?.id ?? "");
    setDraft(null);
    setError(null);
  }

  function send() {
    if (!picked || !draft || pending) return;
    const cents = deposit ? parseMoney(amount) : null;
    if (deposit && !cents) return setError("VALIDATION");
    setError(null);
    start(async () => {
      const res = await offerWaitlistSlotAction({ entryId: picked.id, date, time, depositCents: cents }).catch(() => null);
      if (!res?.ok) return setError(res && !res.ok ? res.code : "NETWORK");
      notify.success(`Oferta enviada para ${firstName(picked.clientName)}`);
      onOpenChange(false);
      onSent();
    });
  }

  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const canSend = !!draft && !loading && !pending;
  return (
    <Root
      direction={side}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        reset();
      }}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[86dvh] max-w-[520px] rounded-t-3xl outline-none",
            "sheet z-60 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={`${SHEET_SCROLL} pt-4`}>
            <Drawer.Title className="flex items-center gap-2.5 text-xl font-bold">
              <IconTile name="send" tint="lavender" />
              Oferecer a vaga
            </Drawer.Title>
            <Drawer.Description className="sr-only">Envia a oferta do horário pelo WhatsApp e lê a resposta do cliente.</Drawer.Description>
            <p className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-primary/10 px-3.5 py-2 text-sm font-bold">
              <Icon name="clock" className="size-4 shrink-0" />
              <span className="min-w-0">
                {openingLabel(date, time)}
                {draft ? ` · ${draft.service}` : ""}
              </span>
            </p>

            {!composing && offer ? (
              <div className="mt-4 rounded-2xl bg-white/60 px-4 py-3">
                <p className="font-bold">Oferta enviada {agoText(offer.at, new Date())}</p>
                <p className="text-sm font-semibold text-muted">
                  Para {entries[0]?.clientName}. {READ_COPY[offer.stage] ?? READ_COPY.offered}
                </p>
              </div>
            ) : (
              <>
                <TileTitle icon="user" tint="pink" className="pb-2 pt-4 text-base">
                  Para quem
                </TileTitle>
                <div role="radiogroup" aria-label="Para quem" className="grid gap-2">
                  {candidates.map((e, i) => (
                    <button
                      key={e.id}
                      type="button"
                      role="radio"
                      aria-checked={e.id === picked?.id}
                      onClick={() => setPickedId(e.id)}
                      disabled={pending}
                      className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2 text-left aria-checked:border-primary aria-checked:bg-primary/5"
                    >
                      <span aria-hidden="true" className="grid size-9 shrink-0 place-content-center rounded-full bg-primary/10 text-sm font-bold">
                        {initials(e.clientName)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{e.clientName}</span>
                        <span className="block text-sm font-semibold text-muted">{waitedText(e.days)}</span>
                      </span>
                      {i === 0 && !reading ? <span className="shrink-0 text-xs font-bold text-primary">1º da fila</span> : null}
                    </button>
                  ))}
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <IconTile name="pix" tint="green" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">Pedir sinal ao confirmar</p>
                    <p className="text-sm font-semibold text-muted">
                      {deposit ? `Pelo Mercado Pago${draft ? `, sugerido ${formatBRL(draft.suggestedDepositCents)}` : ""}` : "O horário confirma na hora"}
                    </p>
                  </div>
                  <Switch checked={deposit} onChange={setDeposit} label="Pedir sinal ao confirmar" disabled={!draft || pending} />
                </div>
                {deposit ? (
                  <label className="mt-3 grid gap-1 text-sm font-bold">
                    Valor do sinal (R$)
                    <input
                      aria-label="Valor do sinal"
                      inputMode="numeric"
                      value={amount}
                      onChange={(e) => setAmount(maskMoney(e.target.value))}
                      placeholder="0,00"
                      autoComplete="off"
                      disabled={pending}
                      className="min-h-13 w-full min-w-0 rounded-2xl border border-line bg-surface px-4 text-base font-semibold"
                    />
                  </label>
                ) : null}

                <TileTitle icon="chat" tint="teal" className="pb-2 pt-4 text-base">
                  Mensagem
                </TileTitle>
                {loading ? (
                  <p className="flex items-center gap-2 text-sm font-semibold text-muted" aria-live="polite">
                    <span className="spin" aria-hidden="true" /> Preparando a mensagem…
                  </p>
                ) : draft ? (
                  <div className="whitespace-pre-line rounded-2xl rounded-tl-md bg-[#dcf8c6] px-4 py-3 text-sm font-semibold text-black/85">
                    {draft.preview}
                  </div>
                ) : null}
              </>
            )}
            {error ? (
              <p role="alert" className="mt-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                {error === "VALIDATION" ? "Digite o valor do sinal ou desligue a chave." : messageFor(error)}
              </p>
            ) : null}
            {composing && !loading && !draft && error ? (
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-2 min-h-11 rounded-full px-4 text-sm font-bold text-primary">
                Tentar de novo
              </button>
            ) : null}
          </div>
          <div className="grid gap-1 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0">
            {composing ? (
              <Botao
                type="button"
                onClick={send}
                disabled={!canSend}
                aria-busy={pending}
                className="btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
              >
                {pending ? <span className="spin" aria-hidden="true" /> : null}
                {pending ? "Enviando…" : "Enviar pelo WhatsApp"}
              </Botao>
            ) : entries.length > 1 ? (
              <Botao
                type="button"
                onClick={() => {
                  setPickedId(entries[1].id);
                  setMode("compose");
                }}
                className="btn-tint flex min-h-13 w-full items-center justify-center rounded-full px-5 font-bold"
              >
                Oferecer a outra pessoa
              </Botao>
            ) : null}
            {onOpenWhatsApp && picked ? (
              <button
                type="button"
                onClick={() => onOpenWhatsApp(picked)}
                disabled={pending}
                className="min-h-11 rounded-full px-4 text-sm font-bold text-primary disabled:opacity-60"
              >
                Abrir no meu WhatsApp
              </button>
            ) : null}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
