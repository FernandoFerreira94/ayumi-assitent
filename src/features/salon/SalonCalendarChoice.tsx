"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { TileTitle } from "@/components/ui/Icon";
import { saveFeatures } from "./actions";
import { orOffline } from "@/lib/or-offline";

/** Ligar ou desligar o calendário do salão não refaz os eventos que já estão no Google (sem ressincronizar tudo). */
const SALON_CALENDAR_NOTE = "Vale para os próximos atendimentos e os que forem alterados.";

const OPTIONS = [
  { all: true, title: "Todo o estabelecimento", sub: "Atendimentos de todos, com o nome de quem atende" },
  { all: false, title: "Só os meus", sub: "Só os atendimentos que você faz" },
] as const;

/**
 * Calendários da dona num salão com equipe (prancha tela 8): o Google e o link do iPhone dela recebem o salão todo
 * ou só os atendimentos dela (`ownerCalendarAll`).
 */
export function SalonCalendarChoice({ all: initial }: { all: boolean }) {
  const [all, setAll] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function pick(next: boolean) {
    if (next === all || busy) return;
    setAll(next);
    setBusy(true);
    const res = await orOffline(saveFeatures({ ownerCalendarAll: next }));
    setBusy(false);
    if (!res.ok) {
      setAll(!next);
      return notify.error(res.code);
    }
    notify.success(
      next ? "Seu calendário recebe os atendimentos de todos" : "Seu calendário recebe só os seus atendimentos",
    );
  }

  return (
    <section
      id="calendario-salao"
      aria-label="Calendário do estabelecimento"
      className="glass grid scroll-mt-6 gap-3 rounded-[1.75rem] p-5"
    >
      <TileTitle as="h2" icon="users" tint="lavender">
        Calendário do estabelecimento
      </TileTitle>
      <div role="radiogroup" aria-label="O que seu calendário recebe" className="grid gap-2">
        {OPTIONS.map((o) => (
          <label
            key={o.title}
            className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] px-4 py-3 ${
              all === o.all ? "border-primary bg-soft/60" : "border-line bg-surface"
            }`}
          >
            <input
              type="radio"
              name="calendario-salao"
              checked={all === o.all}
              disabled={busy}
              onChange={() => pick(o.all)}
              className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
            />
            <span className="min-w-0">
              <b className="block">{o.title}</b>
              <span className="block text-sm font-semibold text-muted">{o.sub}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="-mt-1 text-xs font-semibold text-muted">{SALON_CALENDAR_NOTE}</p>
      <div className="grid gap-1 rounded-2xl bg-soft/60 px-4 py-3">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Como aparece</p>
        <p className="text-sm font-bold">
          {all ? "Bia · Mariana – Gel" : "Mariana – Gel"}{" "}
          <span className="font-semibold text-muted">· 14:30 às 15:30</span>
        </p>
        <p className="text-sm font-semibold text-muted">No Google da Bia: Mariana – Gel</p>
      </div>
      <p className="text-sm font-semibold text-muted">
        Cada profissional conecta o próprio Google ou iPhone e recebe só os próprios. O link do iPhone do responsável segue a mesma
        escolha.
      </p>
    </section>
  );
}
