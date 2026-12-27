"use client";

import Link from "next/link";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { useIosStoreApp } from "@/features/install/useNativeShell";
import { saveFeatures } from "./actions";
import { PayrollPeriodRow } from "./PayrollPeriodRow";
import type { Features } from "./features";
import { orOffline } from "@/lib/or-offline";

type FlagKey = "commissionEnabled" | "professionalSeesAllClients" | "ownerCalendarAll";
type Toggle = { key: FlagKey; title: string; sub: string; on: string; off: string; note?: string };

/** Ligar ou desligar o calendário do salão não refaz os eventos que já estão no Google (sem ressincronizar tudo). */
export const SALON_CALENDAR_NOTE = "Vale para os próximos atendimentos e os que forem alterados.";

const TOGGLES: Toggle[] = [
  {
    key: "commissionEnabled",
    title: "Comissão automática",
    sub: "Calcula o que pagar ou receber de cada profissional",
    on: "Comissão automática ligada",
    off: "Comissão automática desligada",
  },
  {
    key: "professionalSeesAllClients",
    title: "Profissional vê todos os clientes",
    sub: "Desligado: cada um vê só os que atendeu ou cadastrou",
    on: "Cada profissional vê todos os clientes",
    off: "Cada profissional vê só os próprios clientes",
  },
  {
    key: "ownerCalendarAll",
    title: "Calendário do estabelecimento",
    sub: "Seu Google e iPhone recebem os atendimentos de todos",
    on: "Seu calendário recebe os atendimentos de todos",
    off: "Seu calendário recebe só os seus atendimentos",
    note: SALON_CALENDAR_NOTE,
  },
];

/** O que já funciona e se configura em outra tela: a linha só leva até lá. */
const SHORTCUTS = [
  { title: "IA no WhatsApp", sub: "Ajustes › IA", href: "/ajustes/mensagens#ia" },
  { title: "Link de agendamento", sub: "Ajustes › Agendamento online", href: "/ajustes/agendamento" },
  { title: "Sinal online", sub: "Pagamentos › Configurar", href: "/pagamentos?aba=configurar" },
  { title: "Lista de espera", sub: "Vagas, quando há alguém na fila", href: "/vagas" },
  { title: "Aniversário", sub: "Ajustes › Mensagens", href: "/ajustes/mensagens#aniversario" },
];

const AGENT_SHORTCUT = { title: "Agenda automática", sub: "Ajustes › Agenda automática", href: "/ajustes/agenda-automatica" };

/** O que ainda não existe: aparece apagado, sem interruptor. Entregou, sai daqui e vira atalho ou interruptor. */
const SOON = ["Avaliação", "Anamnese", "Agenda automática"];

const row = "flex min-h-16 items-center gap-3 border-t border-line px-4 py-3 first:border-t-0";

/**
 * Ajustes > Recursos (prancha tela 5, só a dona): o plano no topo, os interruptores dos recursos do salão (toast a
 * cada troca; erro volta o interruptor), os atalhos do que se configura em outra tela e o que vem "em breve".
 */
export function FeaturesPanel({
  plan,
  features,
  iosStore,
  agent,
}: {
  plan: "individual" | "empresa";
  features: Features;
  iosStore?: boolean;
  /** Pacote liberado: a Agenda automática vira atalho em vez de "Em breve" */
  agent?: boolean;
}) {
  const ios = useIosStoreApp(iosStore);
  const [state, setState] = useState(features);
  const [busy, setBusy] = useState<FlagKey | null>(null);

  async function flip(t: Toggle, next: boolean) {
    setState((s) => ({ ...s, [t.key]: next }));
    setBusy(t.key);
    const res = await orOffline(saveFeatures({ [t.key]: next }));
    setBusy(null);
    if (!res.ok) {
      setState((s) => ({ ...s, [t.key]: !next }));
      return notify.error(res.code);
    }
    notify.success(next ? t.on : t.off);
  }

  return (
    <div className="grid gap-4">
      <section
        aria-label="Seu plano"
        className="grid gap-0.5 rounded-[1.75rem] bg-gradient-to-br from-[var(--primary)] to-[#a78bfa] px-5 py-4 text-white shadow-[0_10px_30px_-12px_var(--primary)]"
      >
        <span className="text-sm font-semibold opacity-90">Seu plano</span>
        <span className="flex items-center justify-between gap-3">
          <b className="text-2xl">{plan === "empresa" ? "Empresa" : "Individual"}</b>
          <Link
            href="/ajustes/plano"
            className="flex min-h-11 items-center rounded-full bg-white/20 px-4 text-sm font-bold active:opacity-70"
          >
            {ios ? "Ver meu plano" : "Ver planos"}
          </Link>
        </span>
        <span className="text-sm font-semibold opacity-90">
          {plan === "empresa" ? "Até 10 profissionais" : "Uma profissional"}
          {ios ? null : " · liberado para teste"}
        </span>
      </section>

      <ul data-tour="rec-lista" className="glass overflow-hidden rounded-[1.75rem]" aria-label="Recursos">
        {TOGGLES.map((t) => (
          <li key={t.key} data-tour={t.key === "commissionEnabled" ? "rec-comissao" : undefined} className={row}>
            <span className="min-w-0 flex-1">
              <b className="block">{t.title}</b>
              <span className="block text-sm font-semibold text-muted">{t.sub}</span>
              {t.note ? <span className="mt-0.5 block text-xs font-semibold text-muted">{t.note}</span> : null}
            </span>
            <Switch checked={state[t.key]} label={t.title} busy={busy === t.key} onChange={(v) => flip(t, v)} />
          </li>
        ))}
        {state.commissionEnabled ? <PayrollPeriodRow kind={state.payrollPeriod} /> : null}
        {[...SHORTCUTS, ...(agent ? [AGENT_SHORTCUT] : [])].map((s) => (
          <li key={s.href} className="border-t border-line">
            <Link href={s.href} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <b className="block">{s.title}</b>
                <span className="block text-sm font-semibold text-muted">{s.sub}</span>
              </span>
              <Icon name="arrowRight" size={18} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>

      <section className="grid gap-2">
        <p className="px-1 text-xs font-bold uppercase tracking-wide text-muted" id="em-breve">
          Em breve
        </p>
        <ul className="glass overflow-hidden rounded-[1.75rem]" aria-labelledby="em-breve">
          {SOON.filter((t) => !agent || t !== AGENT_SHORTCUT.title).map((t) => (
            <li key={t} className={`${row} min-h-14 opacity-55`}>
              <span className="min-w-0 flex-1 font-bold">{t}</span>
              <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-bold text-primary-text">em breve</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
