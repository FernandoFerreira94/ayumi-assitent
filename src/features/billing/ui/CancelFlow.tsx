"use client";

import { useRouter } from "next/navigation";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { confirmIdentity } from "@/features/native/lock";
import { acceptRetentionOfferAction, cancelSubscriptionAction, saveCancelFeedbackAction } from "../actions";
import { closureDates } from "../closure";
import { OFFER_DAYS, OFFER_PERCENT } from "../offer";
import type { PlanView } from "../view";
import { CANCEL_REASONS, type CancelReason } from "./cancel-reasons";
import { PlanSheetShell, Spinner } from "./PlanSheetShell";
import { fmtPlanDay } from "./status-line";

const HoldCancel = lazy(() => import("./HoldCancel"));

const DAY_MS = 86_400_000;

type Step = "ask" | "invite" | "offer" | "done";
type Offer = NonNullable<PlanView["offer"]>;
type Busy = "offer" | "cancel" | "send";

const secondary = "btn-glass flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70";
const main = "btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70";

/**
 * Cancelar numa folha (sem página nova): segurar para confirmar, convite, proposta só para quem quer ouvir e, depois de
 * cancelado, motivo e novidades opcionais. Sem proposta, segurar já cancela. Nos apps da loja (`store`) nada mostra
 * preço, e no iPhone o desconto não é citado.
 * Quem usa troca a `key` a cada abertura: o que a folha mostra é o do momento em que abriu, mesmo que a tela por baixo
 * se atualize depois de aceitar ou cancelar.
 */
export function CancelFlow({
  open,
  onOpenChange,
  currentPeriodEnd,
  nextPaymentAt,
  offer,
  onStayed,
  store,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fim do período já pago (ISO). */
  currentPeriodEnd: string | null;
  /** Próxima cobrança (ISO). */
  nextPaymentAt: string | null;
  /** Proposta que a conta ainda pode receber; null: segurar já cancela. */
  offer: PlanView["offer"];
  /** Aceitou a proposta: recebe a nova data da cobrança (ISO) e os valores. */
  onStayed: (nextPaymentAt: string, offer: Offer) => void;
  store?: "ios" | "android";
}) {
  const router = useRouter();
  const [shown] = useState(() => ({
    offer,
    usable: new Date(currentPeriodEnd ?? nextPaymentAt ?? Date.now()),
    charge: nextPaymentAt ?? currentPeriodEnd,
    openedAt: Date.now(),
  }));
  const [step, setStep] = useState<Step>("ask");
  const [usableUntil, setUsableUntil] = useState(shown.usable);
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState<Busy | null>(null);
  // Trava síncrona: dois toques no mesmo instante chegam antes de `busy` redesenhar
  const locked = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [step]);

  const purgeAt = closureDates(shown.usable).purgeAt;
  // Mesma conta do servidor (`offerFor`): os dias grátis depois da próxima cobrança, ou de agora se ela já passou
  const chargeAt = shown.charge ? new Date(shown.charge) : null;
  const newChargeAt = chargeAt ? new Date(Math.max(chargeAt.getTime(), shown.openedAt) + OFFER_DAYS * DAY_MS) : null;

  function close() {
    onOpenChange(false);
    if (step === "done") router.refresh();
  }

  async function once(kind: Busy, action: () => Promise<unknown>, retry: () => void) {
    if (locked.current) return;
    locked.current = true;
    setBusy(kind);
    try {
      await action();
    } catch {
      notify.error("NETWORK", retry);
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }

  /** Ponto único de cancelar de verdade; no app com bloqueio, confirma quem é antes. */
  function cancel(): void {
    void once(
      "cancel",
      async () => {
        if (!(await confirmIdentity("Cancelar a assinatura"))) return;
        const r = await cancelSubscriptionAction();
        if (!r.ok) return notify.error(r.code, cancel);
        setUsableUntil(new Date(r.data.usableUntil));
        setStep("done");
      },
      cancel,
    );
  }

  function accept(accepted: Offer): void {
    const again = () => accept(accepted);
    void once(
      "offer",
      async () => {
        const r = await acceptRetentionOfferAction();
        if (!r.ok) return notify.error(r.code, again);
        onOpenChange(false);
        onStayed(r.data.nextPaymentAt, accepted);
        router.refresh();
      },
      again,
    );
  }

  function finish(): void {
    if (!reason && !marketing) return close();
    void once(
      "send",
      async () => {
        const r = await saveCancelFeedbackAction({ reason, marketingOptIn: marketing });
        if (!r.ok) return notify.error(r.code, finish);
        close();
      },
      finish,
    );
  }

  const keepCancelling = (
    <Botao type="button" onClick={cancel} disabled={busy !== null} className={secondary}>
      {busy === "cancel" ? (
        <>
          <Spinner /> Cancelando…
        </>
      ) : (
        "Continuar com o cancelamento"
      )}
    </Botao>
  );

  const texts: Record<Step, { title: string; description: string }> = {
    ask: { title: "Quer mesmo cancelar a assinatura?", description: "Veja o que acontece com a sua conta." },
    invite: {
      title: "Temos uma proposta para você seguir com a gente",
      description: `Quer ouvir antes de ir? Se continuar, a assinatura é cancelada agora e você usa até ${fmtPlanDay(shown.usable)}.`,
    },
    offer: !store
      ? { title: `${OFFER_DAYS} dias grátis e ${OFFER_PERCENT}% de desconto`, description: "O desconto vale na próxima mensalidade." }
      : {
          title: `${OFFER_DAYS} dias grátis`,
          description:
            store === "android"
              ? `E ainda ${OFFER_PERCENT}% de desconto na próxima mensalidade.`
              : "Você continua usando tudo sem pagar nada.",
        },
    done: {
      title: "Assinatura cancelada",
      description: `Você usa tudo até ${fmtPlanDay(usableUntil)} e não será mais cobrado.`,
    },
  };

  return (
    <PlanSheetShell
      open={open}
      onOpenChange={(v) => (v ? onOpenChange(v) : close())}
      busy={busy !== null}
      title={texts[step].title}
      titleRef={title}
      description={texts[step].description}
    >
      {step === "ask" ? (
        <div className="grid gap-4 pb-2">
          <ol data-testid="cancel-timeline" className="grid gap-3 rounded-2xl bg-soft p-4">
            <li className="grid">
              <span className="font-bold">Até {fmtPlanDay(shown.usable)}</span>
              <span className="text-sm font-semibold text-muted">Você usa tudo normalmente</span>
            </li>
            <li className="grid">
              <span className="font-bold">
                De {fmtPlanDay(shown.usable)} a {fmtPlanDay(purgeAt)}
              </span>
              <span className="text-sm font-semibold text-muted">
                Só consulta: vê a agenda e os clientes, baixa os dados ou {store ? "reativa" : "volta a assinar"} sem perder
                nada
              </span>
            </li>
            <li className="grid">
              <span className="font-bold">Depois de {fmtPlanDay(purgeAt)}</span>
              <span className="text-sm font-semibold text-muted">Os dados são apagados. Avisamos 7 dias antes</span>
            </li>
          </ol>
          <div className="grid gap-2">
            <Suspense fallback={<div aria-hidden="true" className="h-13" />}>
              <HoldCancel busy={busy !== null} onConfirm={shown.offer ? () => setStep("invite") : cancel} />
            </Suspense>
            <Botao type="button" onClick={close} disabled={busy !== null} className={secondary}>
              Voltar
            </Botao>
          </div>
        </div>
      ) : null}

      {step === "invite" ? (
        <div className="grid gap-2 pb-2">
          <Botao type="button" onClick={() => setStep("offer")} disabled={busy !== null} className={main}>
            Quero ouvir a proposta
          </Botao>
          {keepCancelling}
        </div>
      ) : null}

      {step === "offer" && shown.offer ? (
        <div className="grid gap-4 pb-2">
          <dl className="rounded-2xl bg-soft px-4 py-1">
            <OfferRow label="Próxima cobrança" before={chargeAt ? fmtPlanDay(chargeAt) : null}>
              {newChargeAt ? fmtPlanDay(newChargeAt) : "-"}
            </OfferRow>
            {store ? null : (
              <>
                <OfferRow label="Valor dela" before={formatBRL(shown.offer.fullCents)}>
                  {formatBRL(shown.offer.discountedCents)}
                </OfferRow>
                <OfferRow label="Depois dela">{formatBRL(shown.offer.fullCents)}</OfferRow>
              </>
            )}
          </dl>
          <p className="text-sm font-semibold text-muted">Você pode cancelar quando quiser, sem multa.</p>
          <div className="grid gap-2">
            <Botao type="button" onClick={() => accept(shown.offer!)} disabled={busy !== null} className={main}>
              {busy === "offer" ? (
                <>
                  <Spinner /> Aplicando…
                </>
              ) : (
                "Aceitar a proposta"
              )}
            </Botao>
            {keepCancelling}
          </div>
        </div>
      ) : null}

      {step === "done" ? (
        <div className="grid gap-4 pb-2">
          <div className="grid gap-2">
            <p className="text-sm font-bold" id="cancel-reason-label">
              Quer contar o motivo? (opcional)
            </p>
            <div role="group" aria-labelledby="cancel-reason-label" className="flex flex-wrap gap-2">
              {CANCEL_REASONS.map((r) => (
                <Botao
                  key={r.id}
                  type="button"
                  aria-pressed={reason === r.id}
                  onClick={() => setReason(reason === r.id ? null : r.id)}
                  disabled={busy !== null}
                  className={`min-h-11 rounded-full border px-4 text-sm font-bold ${reason === r.id ? "border-primary bg-soft" : "border-line"}`}
                >
                  {r.label}
                </Botao>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
            <span className="font-bold">Receber novidades da Bubbly por e-mail</span>
            <Switch
              checked={marketing}
              onChange={setMarketing}
              label="Receber novidades da Bubbly por e-mail"
              disabled={busy !== null}
            />
          </div>
          <Botao type="button" onClick={finish} disabled={busy !== null} className={main}>
            {busy === "send" ? (
              <>
                <Spinner /> Enviando…
              </>
            ) : (
              "Concluir"
            )}
          </Botao>
        </div>
      ) : null}
    </PlanSheetShell>
  );
}

/** Linha da proposta: o que era (riscado) e o que passa a ser. */
function OfferRow({ label, before, children }: { label: string; before?: string | null; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="flex items-baseline gap-2 text-sm font-bold tabular-nums">
        {before ? (
          <s className="font-semibold text-muted">
            <span className="sr-only">antes </span>
            {before}
          </s>
        ) : null}
        <span>{children}</span>
      </dd>
    </div>
  );
}
