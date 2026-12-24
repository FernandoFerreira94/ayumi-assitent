"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { setFreePlanAction } from "../free-plan-action";
import { AUTO_AGENDA_AVAILABLE, autoAgendaPriceCents, PLANS, priceCents, type BillingInterval, type PlanId } from "../plans";
import { PlanSheetShell, Spinner } from "./PlanSheetShell";

export type PlanKey = "individual" | "empresa" | "agenda";

export const INCLUDES: Record<"individual" | "empresa", string[]> = {
  individual: ["Agenda, lembretes e IA que lê as respostas", "Sinal e pagamento pelo seu Mercado Pago", "Clientes, financeiro e pacotes"],
  empresa: ["Tudo do Individual", "Uma agenda para cada profissional", "Comissão e fechamento da equipe"],
};

const TEAM = PLANS.filter((p) => p.kind === "empresa");
const SIZE: Record<string, string> = { empresa_2_3: "2 a 3", empresa_4_6: "4 a 6", empresa_7_10: "7 a 10" };

export function Includes({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-2">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-2 text-sm font-semibold">
          <Icon name="check" size={18} className="mt-0.5 shrink-0 text-ok" />
          {t}
        </li>
      ))}
    </ul>
  );
}

/** Voltar ao Individual com equipe: diz o que fazer, sem desativar ninguém. */
export function TeamTooBig({ team }: { team: number }) {
  return (
    <div className="grid gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold">
      <p>
        Sua equipe tem {team} pessoas, e o Individual é para uma só. Desative as outras na Equipe e volte aqui. O
        histórico delas fica guardado.
      </p>
      <Link href="/equipe" className="font-bold text-primary-text underline">
        Ver minha equipe
      </Link>
    </div>
  );
}

/**
 * Detalhe de um plano de Meu plano, numa folha. `canSwitch` (sem cobrança: desligada ou cortesia) troca o plano da
 * conta de graça pelo servidor (`setFreePlanAction`); com a cobrança ligada a folha só informa, e assinar fica no
 * cartão do topo. Voltar ao Individual com equipe mostra o que fazer, sem desativar ninguém.
 */
export function PlanDetailSheet({
  which,
  onOpenChange,
  interval,
  accountPlan,
  canSwitch,
}: {
  which: PlanKey | null;
  onOpenChange: (open: boolean) => void;
  interval: BillingInterval;
  accountPlan: "individual" | "empresa";
  canSwitch: boolean;
}) {
  const router = useRouter();
  const [size, setSize] = useState<PlanId>(TEAM[0]!.id);
  const [busy, setBusy] = useState(false);
  const [team, setTeam] = useState<number | null>(null);
  const per = interval === "year" ? "ano" : "mês";
  const price = (id: PlanId, agenda = false) =>
    formatBRL(agenda ? autoAgendaPriceCents(id, interval) : priceCents(PLANS.find((p) => p.id === id)!, interval));

  async function switchTo(kind: "individual" | "empresa") {
    if (busy) return;
    setBusy(true);
    try {
      const r = await setFreePlanAction({ kind });
      if (!r.ok) {
        if (r.code === "BILLING_SEATS_EXCEED") setTeam(Number(r.field) || 2);
        else notify.error(r.code, () => void switchTo(kind));
        return;
      }
      notify.success(kind === "empresa" ? "Agora você está no Empresa" : "Agora você está no Individual");
      onOpenChange(false);
      router.refresh();
    } catch {
      notify.error("NETWORK", () => void switchTo(kind));
    } finally {
      setBusy(false);
    }
  }

  const close = (v: boolean) => {
    if (!v) setTeam(null);
    onOpenChange(v);
  };
  const button = (label: string, kind: "individual" | "empresa") => (
    <button
      type="button"
      onClick={() => void switchTo(kind)}
      disabled={busy}
      className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
    >
      {busy ? (
        <>
          <Spinner /> Mudando…
        </>
      ) : (
        label
      )}
    </button>
  );
  const head = (icon: "user" | "users" | "sparkles", tint: "lavender" | "blue" | "pink", name: string, value: string) => (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2.5">
        <IconTile name={icon} tint={tint} />
        <b className="text-lg">{name}</b>
      </span>
      <span className="text-right">
        <b className="tabular-nums">{value}</b>
        <span className="text-xs font-semibold text-muted">/{per}</span>
      </span>
    </div>
  );

  let title = "";
  let body: React.ReactNode = null;
  if (which === "individual") {
    title = "Individual";
    body = (
      <>
        {head("user", "lavender", "Individual", price("individual"))}
        <Includes items={INCLUDES.individual} />
        {team ? <TeamTooBig team={team} /> : null}
        {accountPlan === "individual" ? (
          <p className="rounded-2xl bg-soft px-4 py-3 text-center text-sm font-bold">É o seu plano</p>
        ) : canSwitch && !team ? (
          <>
            <p className="text-sm font-semibold text-muted">O Individual é para uma profissional só.</p>
            {button("Mudar para Individual", "individual")}
          </>
        ) : null}
      </>
    );
  } else if (which === "empresa") {
    title = "Empresa";
    body = (
      <>
        {head("users", "blue", "Empresa", price(size))}
        <div className="grid gap-2">
          <span className="text-sm font-bold text-muted">Quantas pessoas atendem, contando você?</span>
          <div role="radiogroup" aria-label="Tamanho da equipe" className="grid grid-cols-3 gap-1 rounded-full bg-soft p-1">
            {TEAM.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={size === p.id}
                onClick={() => setSize(p.id)}
                className={`min-h-11 rounded-full px-2 text-sm font-bold ${size === p.id ? "bg-primary text-on-primary shadow-sm" : "text-muted"}`}
              >
                {SIZE[p.id] ?? p.name}
              </button>
            ))}
          </div>
        </div>
        <Includes items={INCLUDES.empresa} />
        {accountPlan === "empresa" ? (
          <Link href="/equipe" className="btn-glass flex min-h-12 items-center justify-center rounded-2xl px-5 font-bold">
            Ver minha equipe
          </Link>
        ) : canSwitch ? (
          <>
            <p className="text-sm font-semibold text-muted">Muda na hora, sem cobrança até 31/12.</p>
            {button("Mudar para Empresa", "empresa")}
          </>
        ) : null}
      </>
    );
  } else if (which === "agenda") {
    title = "Agenda automática";
    body = (
      <>
        {head("sparkles", "pink", "Agenda automática", price(accountPlan === "empresa" ? TEAM[0]!.id : "individual", true))}
        <p className="text-sm font-semibold">
          A IA marca, remarca e cancela pelo WhatsApp sozinha. É um adicional que soma ao seu plano.
        </p>
        {AUTO_AGENDA_AVAILABLE ? null : (
          <p className="rounded-2xl bg-wait-bg px-4 py-3 text-center text-sm font-bold text-wait">Em breve</p>
        )}
      </>
    );
  }

  return (
    <PlanSheetShell
      open={which !== null}
      onOpenChange={close}
      busy={busy}
      title={title}
      description={which === "agenda" ? "Adicional do plano" : "Detalhes do plano"}
    >
      <div className="grid gap-4 pb-2">{body}</div>
    </PlanSheetShell>
  );
}
