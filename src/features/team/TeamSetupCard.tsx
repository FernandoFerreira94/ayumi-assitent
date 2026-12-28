"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Cartao } from "@/components/ui/Cartao";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { dismissTeamSetup } from "./actions";
import type { SetupStep } from "./setup-checklist";
import { orOffline } from "@/lib/or-offline";

const STEP: Record<SetupStep, { title: string; href: string; sub?: string }> = {
  add_professionals: { title: "Adicionar profissionais", href: "/equipe" },
  send_invites: { title: "Enviar o link de acesso", href: "/equipe" },
  hours: { title: "Horários de cada um", href: "/equipe" },
  roles_and_terms: { title: "Papel e vínculo", href: "/equipe", sub: "salário, parceria ou aluguel" },
  features: { title: "Recursos do estabelecimento", href: "/recursos" },
  salon_calendar: { title: "Calendário do estabelecimento", href: "/ajustes/calendarios" },
  whatsapp: { title: "Conectar o WhatsApp", href: "/ajustes/whatsapp" },
};

/**
 * "Monte sua equipe" (prancha tela 7): no Painel e no topo da Equipe até terminar. Cada passo abre a tela certa e
 * se marca sozinho pelos dados; o próximo fica em destaque. "Fazer depois" dispensa (só a dona chega a ver).
 */
export function TeamSetupCard({
  steps,
  doneCount,
  accepted,
}: {
  steps: { step: SetupStep; done: boolean }[];
  doneCount: number;
  accepted: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const next = steps.find((s) => !s.done)?.step;

  async function later() {
    setBusy(true);
    const res = await orOffline(dismissTeamSetup());
    setBusy(false);
    if (!res.ok) return notify.error(res.code);
    notify.success("Passo a passo guardado", "Você configura a equipe quando quiser em Ajustes › Equipe");
    router.refresh();
  }

  return (
    <Cartao aria-labelledby="team-setup-title" className="glass mb-4 grid gap-3 rounded-[1.75rem] p-5">
      <button
        data-ajuda=""
        type="button"
        aria-expanded={open}
        aria-controls="team-setup-steps"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center gap-3 rounded-2xl text-left"
      >
        <TileTitle as="h2" id="team-setup-title" icon="users" tint="orange" className="flex-1">
          Monte sua equipe
        </TileTitle>
        <span className="shrink-0 text-sm font-bold text-muted">
          {doneCount} de {steps.length}
        </span>
        <Icon
          name="chevronUp"
          size={18}
          className={`shrink-0 text-muted transition-transform ${open ? "" : "rotate-180"}`}
        />
      </button>
      <div
        role="progressbar"
        aria-label="Passos feitos"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
        className="h-2 overflow-hidden rounded-full bg-soft"
      >
        <div
          className="h-full rounded-full bg-[var(--primary)] transition-[width]"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>
      <div id="team-setup-steps" className={open ? "grid gap-3" : "hidden"} hidden={!open}>
        <ol className="grid gap-1 md:grid-cols-2 md:gap-x-4">
          {steps.map((s, i) => {
            const meta = STEP[s.step];
            const isNext = s.step === next;
            const sub =
              s.step === "send_invites" && accepted > 0
                ? accepted === 1
                  ? "1 aceitou"
                  : `${accepted} aceitaram`
                : meta.sub;
            return (
              <li key={s.step}>
                <Link
                  href={meta.href}
                  className={`flex min-h-12 items-center gap-3 rounded-2xl px-2 py-2 ${isNext ? "bg-soft/70" : ""}`}
                  aria-current={isNext ? "step" : undefined}
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                      s.done
                        ? "bg-ok-bg text-ok"
                        : isNext
                          ? "bg-soft text-primary-text ring-2 ring-[var(--primary)]"
                          : "bg-surface text-muted ring-1 ring-line"
                    }`}
                  >
                    {s.done ? <Icon name="check" size={14} /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block font-bold ${s.done ? "text-muted" : ""}`}>
                      {meta.title}
                      <span className="sr-only">{s.done ? " (feito)" : ""}</span>
                    </span>
                    {sub ? <span className="block text-sm font-semibold text-muted">{sub}</span> : null}
                  </span>
                  {isNext ? <Icon name="arrowRight" size={18} className="text-primary-text" /> : null}
                </Link>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          disabled={busy}
          onClick={later}
          className="min-h-11 justify-self-center rounded-full px-4 text-sm font-bold text-muted"
        >
          Fazer depois
        </button>
      </div>
    </Cartao>
  );
}
