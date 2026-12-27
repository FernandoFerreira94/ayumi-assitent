"use client";

import { useState } from "react";
import { Icon, IconTile } from "@/components/ui/Icon";
import { BotaoLink } from "@/components/ui/Botao";
import { formatBRL } from "@/lib/dates";
import { AUTO_AGENDA_AVAILABLE, autoAgendaPriceCents, PLANS, priceCents, type BillingInterval, type PlanId } from "../plans";
import { payHref } from "../site-choice";
import { primary } from "./pay-shared";
import { PlanSheetShell } from "./PlanSheetShell";
import { Aba, Abas } from "@/components/ui/Abas";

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

export type PlanAction = "subscribe" | "change" | null;

/** Caminho da folha para o pagamento: quem não assina vai com o plano e o período escolhidos; quem já assina, à tela do plano. */
function PayLink({ action, planId, interval }: { action: PlanAction; planId: PlanId; interval: BillingInterval }) {
  if (!action) return null;
  return (
    <BotaoLink acao href={action === "change" ? payHref() : payHref({ planId, interval, autoAgenda: false })} className={primary}>
      {action === "change" ? "Mudar plano ou período" : "Assinar este plano"}
    </BotaoLink>
  );
}

/** Detalhe de um plano de Meu plano, numa folha. Não troca nada aqui: assinar e mudar de plano são em /assinar. */
export function PlanDetailSheet({
  which,
  onOpenChange,
  interval,
  accountPlan,
  action = null,
}: {
  which: PlanKey | null;
  onOpenChange: (open: boolean) => void;
  interval: BillingInterval;
  accountPlan: "individual" | "empresa";
  /** null = sem caminho para pagar (cadastro fechado, cortesia, cobrança atrasada). */
  action?: PlanAction;
}) {
  const [size, setSize] = useState<PlanId>(TEAM[0]!.id);
  const per = interval === "year" ? "ano" : "mês";
  const price = (id: PlanId, agenda = false) =>
    formatBRL(agenda ? autoAgendaPriceCents(id, interval) : priceCents(PLANS.find((p) => p.id === id)!, interval));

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
        {accountPlan === "individual" ? (
          <>
            <p className="rounded-2xl bg-soft px-4 py-3 text-center text-sm font-bold">É o seu plano</p>
            <PayLink action={action} planId="individual" interval={interval} />
          </>
        ) : (
          <p className="text-sm font-semibold text-muted">O Individual é para uma profissional só.</p>
        )}
      </>
    );
  } else if (which === "empresa") {
    title = "Empresa";
    body = (
      <>
        {head("users", "blue", "Empresa", price(size))}
        <div className="grid gap-2">
          <span className="text-sm font-bold text-muted">Quantas pessoas atendem, contando você?</span>
          <Abas
            papel="radiogroup"
            label="Tamanho da equipe"
            value={size}
            antes="grid grid-cols-3 gap-1 rounded-full bg-soft p-1"
            className="grid grid-cols-3"
          >
            {TEAM.map((p) => (
              <Aba
                key={p.id}
                on={size === p.id}
                role="radio"
                aria-checked={size === p.id}
                onClick={() => setSize(p.id)}
                antes={`min-h-11 rounded-full px-2 text-sm font-bold ${size === p.id ? "bg-primary text-on-primary shadow-sm" : "text-muted"}`}
                className="px-2 text-sm"
              >
                {SIZE[p.id] ?? p.name}
              </Aba>
            ))}
          </Abas>
        </div>
        <Includes items={INCLUDES.empresa} />
        {accountPlan === "empresa" ? (
          <>
            <PayLink action={action} planId={size} interval={interval} />
            <BotaoLink href="/equipe" className="btn-glass flex min-h-12 items-center justify-center rounded-2xl px-5 font-bold">
              Ver minha equipe
            </BotaoLink>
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
      onOpenChange={onOpenChange}
      title={title}
      description={which === "agenda" ? "Adicional do plano" : "Detalhes do plano"}
    >
      <div className="grid gap-4 pb-2">{body}</div>
    </PlanSheetShell>
  );
}
