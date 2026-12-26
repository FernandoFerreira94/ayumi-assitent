"use client";

import { IconTile } from "@/components/ui/Icon";
import { BotaoLink } from "@/components/ui/Botao";
import { useIosStoreApp } from "@/features/install/useNativeShell";
import { LAUNCH_FREE } from "../plans";
import type { PlanView } from "../view";
import { planStatusLine, storePlanBadge } from "./status-line";

/** Situação curta do plano para o selo do cartão: sem cobrança, a promessa do lançamento; senão, a linha de Ajustes. */
function badge(v: PlanView): { text: string; tone: "ok" | "wait" } {
  if (v.state === "off") return { text: LAUNCH_FREE ? "Grátis até 31/12" : "Sem cobrança", tone: "ok" };
  if (v.state === "past_due" || v.state === "read_only" || v.state === "canceled")
    return { text: planStatusLine(v), tone: "wait" };
  return { text: v.state === "active" ? "Ativo" : planStatusLine(v), tone: "ok" };
}

/** Topo de Meu perfil, só para a dona (prancha meu plano e pacotes, tela 2): plano da conta, situação e atalho. */
export function ProfilePlanCard({ view, iosStore }: { view: PlanView; iosStore?: boolean }) {
  const ios = useIosStoreApp(iosStore);
  const b = ios ? storePlanBadge(view) : badge(view);
  return (
    <section aria-label="Seu plano" className="glass grid gap-3 rounded-[1.4rem] p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <IconTile name="sparkles" tint="lavender" />
          <span className="grid">
            <span className="text-sm font-semibold text-muted">Seu plano</span>
            <b className="text-lg">{view.accountPlan === "empresa" ? "Empresa" : "Individual"}</b>
          </span>
        </span>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${b.tone === "ok" ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}
        >
          {b.text}
        </span>
      </div>
      <BotaoLink href="/ajustes/plano" className="btn-glass flex min-h-12 items-center justify-center rounded-2xl px-5 font-bold">
        {ios ? "Ver meu plano" : "Ver planos"}
      </BotaoLink>
    </section>
  );
}
