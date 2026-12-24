"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { Wordmark } from "@/components/brand/Wordmark";
import { useNativeShell } from "@/features/install/useNativeShell";
import { payState } from "../pay-state";
import { loginHref, payHref, type SiteChoice } from "../site-choice";
import type { PlanView } from "../view";
import { ManageSubscription } from "./ManageSubscription";
import { PayForm } from "./PayForm";
import { PlanConfirming } from "./PlanConfirming";
import { fmtPlanDate } from "./status-line";

const noSubscription = () => () => {};

const DEFAULT_CHOICE: SiteChoice = { planId: "individual", interval: "month", autoAgenda: false };

const primary = "btn-tint flex min-h-13 w-full items-center justify-center rounded-2xl px-5 font-bold";

/** Tela de um recado só, no meio: título, uma frase e no máximo um botão. */
function Notice({ title, children, home = true }: { title: string; children: React.ReactNode; home?: boolean }) {
  return (
    <div className="m-auto grid w-full max-w-sm justify-items-center gap-4 text-center">
      <Mascot size={112} />
      <h1 className="text-balance text-3xl font-bold">{title}</h1>
      <div className="w-full font-semibold text-muted">{children}</div>
      {home ? (
        <Link href="/agenda" className={primary}>
          Ir para o Bubbly
        </Link>
      ) : null}
    </div>
  );
}

export type PayPageProps = {
  /** Palpite do servidor: aberto pelo app da loja. */
  native: boolean;
  logged: boolean;
  owner: boolean;
  accountClosed: boolean;
  open: boolean;
  returned: boolean;
  view: PlanView | null;
  choice: SiteChoice | null;
  /** Dia da primeira cobrança; null = cobra hoje. */
  chargeDay: string | null;
};

/** Página /assinar: um estado por vez. O que mostrar sai de `payState`. */
export function PayPage(p: PayPageProps) {
  const native = useNativeShell(p.native);
  // O preço só aparece depois de o aparelho dizer se é o app da loja (o servidor pode não ter visto o BubblyApp/)
  const settled = useSyncExternalStore(noSubscription, () => true, () => false);
  const state = payState({ ...p, native, view: p.view?.state ?? null });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-5 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),20px)] md:max-w-[1040px] md:px-10">
      <header className="flex min-h-11 items-center justify-between">
        <span className="flex items-center gap-2 text-2xl">
          <Mascot size={32} />
          <Wordmark />
        </span>
        {settled && state === "visitor" ? (
          <Link href={loginHref(p.choice ?? DEFAULT_CHOICE)} className="flex min-h-11 items-center font-bold text-primary-text">
            Entrar
          </Link>
        ) : null}
      </header>
      <div className="flex flex-1 flex-col py-6">{settled ? <Body {...p} state={state} /> : <div className="skel my-auto h-13 rounded-2xl" aria-hidden="true" />}</div>
    </main>
  );
}

function Body({ state, view, choice, chargeDay, returned }: PayPageProps & { state: ReturnType<typeof payState> }) {
  switch (state) {
    case "app":
      // Regra das lojas: sem preço, link nem botão
      return (
        <Notice title="Esta página não abre no aplicativo" home={false}>
          <p>Seus dados do plano ficam em Ajustes.</p>
        </Notice>
      );
    case "not_owner":
      return (
        <Notice title="Só quem criou o estabelecimento pode assinar">
          <p>Peça para essa pessoa abrir esta página.</p>
        </Notice>
      );
    case "closed":
      return (
        <Notice title="Sua conta está encerrada">
          <p>Entre no Bubbly para começar de novo.</p>
        </Notice>
      );
    case "soon":
      return (
        <Notice title="O Bubbly está grátis">
          <p>O cadastro do pagamento abre em breve.</p>
        </Notice>
      );
    case "courtesy":
      return (
        <Notice title="Sua conta está em cortesia">
          <p>Tudo liberado, sem cobrança.</p>
        </Notice>
      );
    case "confirming":
      return (
        <Notice title="Falta só confirmar" home={false}>
          <div className="glass rounded-3xl p-4 text-left text-fg">
            <PlanConfirming poll />
          </div>
          <Link href={payHref(choice ?? undefined)} className="mt-2 flex min-h-11 items-center justify-center font-bold text-primary-text">
            Não terminou o cadastro? Continuar
          </Link>
        </Notice>
      );
    case "visitor":
    case "choose":
      return (
        <PayForm
          initial={choice ?? DEFAULT_CHOICE}
          chargeDay={chargeDay}
          payerEmail={state === "choose" ? (view?.defaultPayerEmail ?? "") : null}
        />
      );
    case "active":
    case "past_due":
      // Na volta do Mercado Pago, a confirmação termina aqui
      if (returned && state === "active" && view && !view.cancelAtPeriodEnd)
        return (
          <Notice title="Tudo certo">
            <p>
              Seu cartão está cadastrado.
              {chargeDateLine(view)}
            </p>
          </Notice>
        );
      return view ? <ManageSubscription view={view} /> : null;
  }
}

function chargeDateLine(view: PlanView): string {
  if (!view.nextPaymentAt) return "";
  return ` A ${view.trialEndsAt ? "primeira" : "próxima"} cobrança é em ${fmtPlanDate(view.nextPaymentAt)}.`;
}
