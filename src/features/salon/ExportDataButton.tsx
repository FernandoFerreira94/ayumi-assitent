"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { IconTile } from "@/components/ui/Icon";
import { exportMyData } from "./actions";
import { RowContent } from "@/features/settings/SettingsList";
import { TileTitle } from "@/components/ui/Icon";

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Baixar meus dados (LGPD, portabilidade): clientes, agendamentos e despesas em planilhas CSV. */
export function ExportDataButton({ variant = "card" }: { variant?: "card" | "row" | "solta" } = {}) {
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    const res = await exportMyData().catch(() => null);
    setBusy(false);
    if (!res?.ok) return notify.error(res && !res.ok ? res.code : "NETWORK", () => void run());
    const day = new Date().toISOString().slice(0, 10);
    download(`bubbly-clientes-${day}.csv`, res.data.clientes);
    download(`bubbly-agendamentos-${day}.csv`, res.data.agendamentos);
    download(`bubbly-despesas-${day}.csv`, res.data.despesas);
    download(`bubbly-vendas-${day}.csv`, res.data.vendas);
    download(`bubbly-equipe-${day}.csv`, res.data.equipe);
    for (const nome of ["pacotes", "carteira", "fichas"] as const) {
      const csv = res.data[nome];
      if (csv) download(`bubbly-${nome}-${day}.csv`, csv);
    }
    if (res.data.agendaAutomatica) download(`bubbly-agenda-automatica-${day}.csv`, res.data.agendaAutomatica);
    notify.success("Planilhas baixadas");
  }

  if (variant === "solta")
    return (
      <button type="button" onClick={() => void run()} disabled={busy} aria-busy={busy} aria-label="Exportar meus dados" className="linha-solta disabled:opacity-70">
        <RowContent
          grande
          icon="download"
          tint="teal"
          title={busy ? "Preparando…" : "Baixar meus dados"}
          status="Clientes, agenda e despesas em planilhas"
        />
      </button>
    );

  if (variant === "row")
    return (
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        aria-busy={busy}
        className="flex min-h-14 w-full items-center gap-3 text-left disabled:opacity-70"
      >
        <IconTile name="download" tint="blue" />
        <span className="grid">
          <span className="font-bold">{busy ? "Preparando…" : "Exportar meus dados"}</span>
          <span className="text-sm font-semibold text-muted">Planilha com clientes, serviços e histórico</span>
        </span>
      </button>
    );

  return (
    <section aria-label="Seus dados" className="glass grid gap-2 rounded-[1.75rem] p-5">
      <TileTitle as="h2" icon="download" tint="blue">
        Seus dados
      </TileTitle>
      <p className="text-sm font-semibold text-muted">Baixe seus clientes, agendamentos, despesas e equipe em planilhas.</p>
      <Botao
        type="button"
        onClick={() => void run()}
        disabled={busy}
        aria-busy={busy}
        className="btn-glass flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
      >
        {busy ? <span className="spin" aria-hidden="true" /> : null}
        {busy ? "Preparando…" : "Baixar meus dados"}
      </Botao>
    </section>
  );
}
