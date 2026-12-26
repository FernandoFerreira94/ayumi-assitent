"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Switch } from "@/components/ui/Switch";
import { confirmIdentity } from "@/features/native/lock";
import { acceptRetentionOfferAction, cancelSubscriptionAction } from "../actions";
import { closureDates } from "../closure";
import { CANCEL_REASONS, type CancelReason } from "./cancel-reasons";
import { PlanSheetShell, Spinner } from "./PlanSheetShell";
import { fmtPlanDay } from "./status-line";

const DAY_MS = 86_400_000;
const OFFER_DAYS = 14;

type Step = 1 | 2 | 3;

/**
 * Cancelar em 3 etapas dentro de uma folha (sem página nova): oferta de 14 dias, motivo (com a mesma oferta para
 * quem acha caro) e confirmação com a linha do tempo. A oferta só aparece enquanto não foi usada nesta assinatura.
 */
export function CancelFlow({
  open,
  onOpenChange,
  currentPeriodEnd,
  nextPaymentAt,
  offerUsed,
  onStayed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fim do período já pago (ISO). */
  currentPeriodEnd: string | null;
  /** Próxima cobrança (ISO). */
  nextPaymentAt: string | null;
  /** A oferta de 14 dias já foi usada: o fluxo pula a etapa 1 e esconde o bloco da etapa 2. */
  offerUsed: boolean;
  /** Aceitou a oferta: recebe a nova data da cobrança (ISO). */
  onStayed: (nextPaymentAt: string) => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(offerUsed ? 2 : 1);
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState<"offer" | "cancel" | null>(null);

  const until = currentPeriodEnd ?? nextPaymentAt;
  const usable = until ? new Date(until) : new Date();
  const purgeAt = closureDates(usable).purgeAt;
  const chargeDate = nextPaymentAt ?? currentPeriodEnd;
  const offerDate = chargeDate ? new Date(new Date(chargeDate).getTime() + OFFER_DAYS * DAY_MS) : null;

  async function accept() {
    if (busy) return;
    setBusy("offer");
    try {
      const r = await acceptRetentionOfferAction();
      if (!r.ok) {
        notify.error(r.code, () => void accept());
        return;
      }
      onOpenChange(false);
      onStayed(r.data.nextPaymentAt);
      router.refresh();
    } catch {
      notify.error("NETWORK", () => void accept());
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    if (busy || !reason) return;
    if (!(await confirmIdentity("Cancelar a assinatura"))) return;
    setBusy("cancel");
    try {
      const r = await cancelSubscriptionAction({ reason, marketingOptIn: marketing });
      if (!r.ok) {
        notify.error(r.code, () => void cancel());
        return;
      }
      notify.success("Assinatura cancelada");
      onOpenChange(false);
      router.refresh();
    } catch {
      notify.error("NETWORK", () => void cancel());
    } finally {
      setBusy(null);
    }
  }

  const offerButton = (label: string) => (
    <Botao
      type="button"
      onClick={() => void accept()}
      disabled={busy !== null}
      className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
    >
      {busy === "offer" ? (
        <>
          <Spinner /> Aplicando…
        </>
      ) : (
        label
      )}
    </Botao>
  );

  return (
    <PlanSheetShell
      open={open}
      onOpenChange={onOpenChange}
      busy={busy !== null}
      title="Cancelar assinatura"
      description={`Etapa ${step} de 3`}
    >
      {step === 1 ? (
        <div className="grid gap-4 pb-2">
          <div className="grid gap-1">
            <h3 className="text-lg font-bold">Antes de ir, fica mais 14 dias por nossa conta?</h3>
            <p className="text-sm font-semibold text-muted">
              Você continua usando tudo sem pagar nada. Se no fim dos 14 dias ainda quiser sair, é só voltar aqui.
            </p>
          </div>
          <dl className="rounded-2xl bg-soft px-4 py-1">
            <div className="flex items-baseline justify-between gap-3 border-b border-line py-2.5">
              <dt className="text-sm font-semibold text-muted">Próxima cobrança hoje</dt>
              <dd className="text-sm font-bold">{chargeDate ? fmtPlanDay(chargeDate) : "-"}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-2.5">
              <dt className="text-sm font-semibold text-muted">
                Com a oferta
                {offerDate ? <span className="block">{fmtPlanDay(offerDate)}, 14 dias depois</span> : null}
              </dt>
              <dd className="text-sm font-bold text-success">Grátis</dd>
            </div>
          </dl>
          <div className="grid gap-2">
            {offerButton("Quero os 14 dias grátis")}
            <Botao
              type="button"
              onClick={() => setStep(2)}
              disabled={busy !== null}
              className="btn-glass min-h-13 rounded-2xl px-5 font-bold"
            >
              Não, continuar cancelando
            </Botao>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="grid gap-4 pb-2">
          <div className="grid gap-1">
            <h3 className="text-lg font-bold">O que fez você querer sair?</h3>
            <p className="text-sm font-semibold text-muted">Sua resposta muda o que a gente te oferece agora.</p>
          </div>
          <div role="radiogroup" aria-label="Motivo" className="grid gap-2">
            {CANCEL_REASONS.map((r) => {
              const on = reason === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setReason(r.id)}
                  disabled={busy !== null}
                  className={`flex min-h-13 items-center rounded-2xl border px-4 text-left font-bold ${on ? "border-primary bg-soft" : "border-line"}`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
          {reason === "caro" && !offerUsed ? (
            <div className="grid gap-3 rounded-2xl bg-soft p-4">
              <div className="grid gap-1">
                <p className="font-bold">Para quem está achando caro</p>
                <p className="text-sm font-semibold text-muted">
                  Fique mais 14 dias grátis e tente pagar de novo com calma. Nada da sua agenda se perde.
                </p>
              </div>
              {offerButton("Fico com os 14 dias grátis")}
            </div>
          ) : null}
          <Botao
            type="button"
            onClick={() => setStep(3)}
            disabled={!reason || busy !== null}
            className="btn-glass min-h-13 rounded-2xl px-5 font-bold disabled:opacity-50"
          >
            {reason === "caro" && !offerUsed ? "Mesmo assim, quero cancelar" : "Continuar"}
          </Botao>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="grid gap-4 pb-2">
          <div className="grid gap-1">
            <h3 className="text-lg font-bold">Tudo certo para cancelar</h3>
            <p className="text-sm font-semibold text-muted">Veja o que acontece com a sua conta.</p>
          </div>
          <div className="grid gap-2">
            <p className="text-sm font-bold">O que muda</p>
            <ol data-testid="cancel-timeline" className="grid gap-3 rounded-2xl bg-soft p-4">
              <li className="grid">
                <span className="font-bold">Até {fmtPlanDay(usable)}</span>
                <span className="text-sm font-semibold text-muted">Você usa normalmente até o fim do período pago</span>
              </li>
              <li className="grid">
                <span className="font-bold">
                  De {fmtPlanDay(usable)} a {fmtPlanDay(purgeAt)}
                </span>
                <span className="text-sm font-semibold text-muted">
                  Só consulta: você vê agenda e clientes, exporta seus dados ou reativa sem perder nada
                </span>
              </li>
              <li className="grid">
                <span className="font-bold">Depois de {fmtPlanDay(purgeAt)}</span>
                <span className="text-sm font-semibold text-muted">
                  Avisamos 7 dias antes. Aí os dados são apagados e fica só o que a lei exige
                </span>
              </li>
            </ol>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
            <span className="min-w-0">
              <span className="block font-bold">Receber novidades da Bubbly</span>
              <span className="block text-sm font-semibold text-muted">
                Promoções e mensagens em datas especiais, por e-mail. Dá para sair pelo link no próprio e-mail.
              </span>
            </span>
            <Switch checked={marketing} onChange={setMarketing} label="Receber novidades da Bubbly" disabled={busy !== null} />
          </div>
          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => void cancel()}
              disabled={busy !== null || !reason}
              className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-fail-bg px-5 font-bold text-fail disabled:opacity-70"
            >
              {busy === "cancel" ? (
                <>
                  <Spinner /> Cancelando…
                </>
              ) : (
                "Cancelar assinatura"
              )}
            </button>
            <Botao
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={busy !== null}
              className="btn-glass min-h-13 rounded-2xl px-5 font-bold"
            >
              Mudei de ideia, quero ficar
            </Botao>
          </div>
        </div>
      ) : null}
    </PlanSheetShell>
  );
}
