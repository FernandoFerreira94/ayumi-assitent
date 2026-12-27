"use client";

import { useState } from "react";
import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { useIosStoreApp, useNativeShell, useSettled } from "@/features/install/useNativeShell";
import { formatBRL } from "@/lib/dates";
import { chargeDay } from "../pay-state";
import { AUTO_AGENDA_AVAILABLE, autoAgendaPriceCents, getPlan, LAUNCH_FREE, PLANS, priceCents, type BillingInterval, type PlanId } from "../plans";
import type { PlanView } from "../view";
import { PlanCard } from "./PlanCard";
import { PlanDetailSheet, type PlanAction, type PlanKey } from "./PlanDetailSheet";
import { StorePlan } from "./StorePlan";
import { useServerNow } from "./useServerNow";
import { Aba, Abas } from "@/components/ui/Abas";

/** Preço que a lista mostra: Individual e Agenda pelo plano da conta; Empresa pela menor faixa ("a partir de"). */
function rowPrice(id: PlanId, interval: BillingInterval, autoAgenda = false) {
  const plan = getPlan(id);
  if (!plan) return "";
  return formatBRL(autoAgenda ? autoAgendaPriceCents(id, interval) : priceCents(plan, interval));
}

function Row({
  icon,
  tint,
  title,
  sub,
  price,
  from = false,
  tag,
  current = false,
  onOpen,
  per,
}: {
  icon: IconName;
  tint: Tint;
  title: string;
  sub: string;
  price: string;
  from?: boolean;
  tag?: React.ReactNode;
  current?: boolean;
  onOpen: () => void;
  per: string;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${title}${current ? ", seu plano" : ""}. Ver detalhes`}
      className={`glass grid min-h-20 gap-1.5 rounded-[1.4rem] p-4 text-left active:scale-[0.99] ${current ? "ring-2 ring-primary" : ""}`}
    >
      <span className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <IconTile name={icon} tint={tint} />
          <b className="truncate text-[17px]">{title}</b>
        </span>
        {tag}
      </span>
      <span className="flex items-end justify-between gap-3">
        <span className="text-sm font-semibold text-muted">{sub}</span>
        <span className="shrink-0 text-right">
          {from ? <span className="block text-xs font-semibold leading-none text-muted">a partir de</span> : null}
          <b className="tabular-nums">{price}</b>
          <span className="text-xs font-semibold text-muted">/{per}</span>
        </span>
      </span>
    </button>
  );
}

const chip = "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold";

type MyPlanProps = {
  view: PlanView;
  /** Palpite do servidor: app da loja no iPhone. */
  iosStore?: boolean;
  /** Palpite do servidor: app da loja (iPhone ou Android). */
  native?: boolean;
  /** O cadastro do pagamento está aberto para este estabelecimento. */
  checkoutOpen?: boolean;
  /** Fim do período já pago de uma assinatura cancelada. */
  paidUntil?: string | null;
  /** Hora do servidor ao montar a página. */
  serverNow: string;
};

/** No app da loja, a tela sem preço nem botão de pagar; no navegador, o plano e o caminho para /assinar. */
export function MyPlan({ view, iosStore, native, checkoutOpen = false, paidUntil = null, serverNow }: MyPlanProps) {
  const ios = useIosStoreApp(iosStore);
  const app = useNativeShell(native);
  // A data é relida com a tela aberta (o teste pode acabar); a conta é a mesma de /assinar
  const { now } = useServerNow(serverNow);
  // Preço e link para pagar só depois de o aparelho dizer que não é o app da loja (o servidor pode não ter visto)
  const settled = useSettled();
  if (ios || app) return <StorePlan view={view} android={!ios} />;
  if (!settled) return <div className="skel h-60 rounded-[1.4rem]" aria-hidden="true" />;
  return <PlanList view={view} checkoutOpen={checkoutOpen} chargeOn={chargeDay(view.trialEndsAt, paidUntil, now)} />;
}

/** O que a folha do plano oferece: assinar, mudar (só a assinatura em dia, sem cancelamento agendado) ou nada. */
function planAction(view: PlanView, checkoutOpen: boolean): PlanAction {
  if (!checkoutOpen) return null;
  if (view.state === "active") return view.cancelAtPeriodEnd ? null : "change";
  return ["trial", "none", "pending", "canceled", "read_only"].includes(view.state) ? "subscribe" : null;
}

/**
 * Meu plano (prancha meu plano e pacotes, variação A): o plano de agora no topo e uma lista curta dos planos, com o
 * detalhe numa folha, que leva ao pagamento. Nenhuma troca é feita aqui. Sem cobrança o topo diz o plano da conta; com ela, é o
 * `PlanCard`.
 */
function PlanList({ view, checkoutOpen, chargeOn }: { view: PlanView; checkoutOpen: boolean; chargeOn: string | null }) {
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [open, setOpen] = useState<PlanKey | null>(null);
  const emp = view.accountPlan === "empresa";
  const per = interval === "year" ? "ano" : "mês";
  const mine = <span className={`${chip} bg-soft text-primary-text`}>Seu plano</span>;
  const firstTeam = PLANS.find((p) => p.kind === "empresa")!.id;

  return (
    <div className="grid gap-3">
      {view.state === "off" ? (
        <section aria-label="Seu plano agora" className="glass grid gap-1 rounded-[1.4rem] p-4">
          <span className="text-sm font-semibold text-muted">Você está no</span>
          <span className="flex items-center justify-between gap-3">
            <b className="text-2xl">{emp ? "Empresa" : "Individual"}</b>
            <span className={`${chip} bg-ok-bg text-ok`}>{LAUNCH_FREE ? "Grátis até 31/12" : "Sem cobrança"}</span>
          </span>
          <p className="text-sm font-semibold text-muted">
            {emp ? "Até 10 profissionais na equipe." : "Para uma profissional."} Tudo liberado, sem cartão.
          </p>
        </section>
      ) : (
        <PlanCard view={view} checkoutOpen={checkoutOpen} chargeOn={chargeOn} />
      )}

      <Abas
        papel="radiogroup"
        label="Período"
        value={interval}
        antes="grid grid-cols-2 gap-1 rounded-full bg-soft p-1"
        className="grid grid-cols-2"
      >
        {(["month", "year"] as const).map((i) => (
          <Aba
            key={i}
            on={interval === i}
            role="radio"
            aria-checked={interval === i}
            onClick={() => setInterval(i)}
            antes={`min-h-11 rounded-full px-3 text-sm font-bold ${interval === i ? "bg-primary text-on-primary shadow-sm" : "text-muted"}`}
            className="px-3 text-sm"
          >
            {i === "month" ? "Mensal" : "Anual −2 meses"}
          </Aba>
        ))}
      </Abas>

      <Row
        icon="user"
        tint="lavender"
        title="Individual"
        sub="Para quem atende sozinho"
        price={rowPrice("individual", interval)}
        per={per}
        tag={emp ? undefined : mine}
        current={!emp}
        onOpen={() => setOpen("individual")}
      />
      <Row
        icon="users"
        tint="blue"
        title="Empresa"
        sub="Equipes de 2 a 10"
        price={rowPrice(firstTeam, interval)}
        from={!emp}
        per={per}
        tag={emp ? mine : undefined}
        current={emp}
        onOpen={() => setOpen("empresa")}
      />
      <Row
        icon="sparkles"
        tint="pink"
        title="Agenda automática"
        sub="Soma ao seu plano"
        price={rowPrice(emp ? firstTeam : "individual", interval, true)}
        per={per}
        tag={AUTO_AGENDA_AVAILABLE ? undefined : <span className={`${chip} bg-wait-bg text-wait`}>Em breve</span>}
        onOpen={() => setOpen("agenda")}
      />

      <PlanDetailSheet
        which={open}
        onOpenChange={(v) => !v && setOpen(null)}
        interval={interval}
        accountPlan={view.accountPlan}
        action={planAction(view, checkoutOpen)}
      />
    </div>
  );
}
