"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { requestContacts } from "@/features/contacts/share-actions";
import type { ShareStatus } from "@/features/contacts/share-rules";

/** "Clientes dela" na folha da Equipe (só a dona). */
export type ProClients = { served: number; imported: number; status: ShareStatus; sharedAt: string | null };

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

export function ProClientsBlock({
  professionalId,
  clients,
  onChanged,
}: {
  professionalId: string;
  clients: ProClients;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const { served, imported, status, sharedAt } = clients;

  async function ask() {
    setBusy(true);
    const res = await requestContacts(professionalId).catch(() => null);
    setBusy(false);
    if (!res?.ok) return notify.error(res ? res.code : "NETWORK");
    notify.success("Pedido enviado", "Ela recebe um aviso e decide");
    onChanged();
  }

  const [line, tone] =
    status === "shared"
      ? [sharedAt ? `Compartilhou em ${shortDay(sharedAt)}` : "Compartilhou", "bg-ok-bg text-ok"]
      : status === "requested"
        ? ["Pedido enviado", "bg-wait-bg text-wait"]
        : status === "stopped"
          ? ["Desligado em Meu perfil", "bg-soft text-muted"]
          : ["Ainda não", "bg-soft text-muted"];
  const canAsk = status !== "shared" && status !== "stopped";

  return (
    <section className="glass grid gap-3 rounded-2xl p-4" aria-label="Clientes dela">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">Clientes dela</p>
      <div className="grid grid-cols-2 gap-2">
        <p className="grid justify-items-center rounded-2xl bg-soft py-3">
          <b className="text-xl tabular-nums">{served}</b>
          <span className="text-xs font-semibold text-muted">atende no salão</span>
        </p>
        <p className="grid justify-items-center rounded-2xl bg-soft py-3">
          <b className="text-xl tabular-nums">{imported}</b>
          <span className="text-xs font-semibold text-muted">trouxe de fora</span>
        </p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-bold">Contatos de fora</span>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${tone}`}>{line}</span>
      </div>
      {canAsk ? (
        <>
          <button
            type="button"
            onClick={() => void ask()}
            disabled={busy}
            aria-busy={busy}
            className="min-h-12 rounded-full bg-soft px-4 font-bold text-primary-text disabled:opacity-60"
          >
            Pedir para trazer os clientes
          </button>
          <p className="text-xs font-semibold text-muted">Ela recebe um aviso e decide. Você pode pedir 1 vez por semana.</p>
        </>
      ) : null}
    </section>
  );
}
