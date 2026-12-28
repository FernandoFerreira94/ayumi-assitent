"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Aba, Abas } from "@/components/ui/Abas";
import { Botao } from "@/components/ui/Botao";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { setAgentAddonAdminAction, setAgentPlatformAdminAction } from "../agenda-ia-actions";
import type { AgentAccount } from "../agenda-ia-queries";
import type { TermUnit } from "../agenda-ia-rules";
import { AdminBlock, AdminBlockBody, adminRow, adminRows } from "./AdminBlock";
import { fmtDate } from "./format";
import { adminInput } from "./styles";

const SHOWN = 6;
const TAB = "min-h-11 rounded-xl px-3 text-sm font-bold";
const UNITS: { value: TermUnit; label: string }[] = [
  { value: "days", label: "Dias" },
  { value: "months", label: "Meses" },
];

/** Uma conta: situação, prazo em dias ou meses (vazio = sem prazo), liberar e desligar. */
function Row({ account }: { account: AgentAccount }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<TermUnit>("months");
  const [pending, start] = useTransition();
  const expired = account.on && !!account.until && new Date(account.until) <= new Date();
  const status = !account.on ? "Desligada" : expired ? "Vencida" : account.until ? `Até ${fmtDate(new Date(account.until))}` : "Sem prazo";

  function apply(on: boolean) {
    start(async () => {
      const res = await setAgentAddonAdminAction({
        tenantId: account.tenantId,
        on,
        unit,
        amount: on && amount ? Number(amount) : undefined,
      }).catch(() => null);
      if (!res?.ok) {
        notify.error(res ? res.code : "NETWORK");
        return;
      }
      notify.success(on ? "Agenda automática liberada" : "Agenda automática desligada", account.name);
      setAmount("");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <li className={`grid gap-2 ${adminRow}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-3 text-left">
        <span className="grid min-w-0 flex-1">
          <span className="truncate font-bold">{account.name}</span>
          <span className="truncate text-sm font-semibold text-muted">{account.ownerEmail || "sem e-mail"}</span>
        </span>
        <span className={`text-sm font-bold ${account.on && !expired ? "text-ok" : "text-muted"}`}>{status}</span>
      </button>
      {open ? (
        <div className="grid gap-2">
          <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-2">
            <label>
              <span className="sr-only">Prazo (vazio = sem prazo)</span>
              <input
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 3))}
                placeholder="Sem prazo"
                className={`${adminInput} min-h-11 w-full`}
              />
            </label>
            <Abas papel="group" label="Unidade do prazo" value={unit} antes="grid grid-cols-2 gap-1 rounded-2xl bg-bg p-1" className="grid grid-cols-2">
              {UNITS.map((u) => (
                <Aba
                  key={u.value}
                  on={unit === u.value}
                  aria-pressed={unit === u.value}
                  antes={`${TAB} ${unit === u.value ? "bg-surface" : "text-muted"}`}
                  className={TAB}
                  onClick={() => setUnit(u.value)}
                >
                  {u.label}
                </Aba>
              ))}
            </Abas>
          </div>
          <div className="flex flex-wrap gap-2">
            <Botao type="button" onClick={() => apply(true)} disabled={pending} className="btn-tint min-h-11 rounded-2xl px-4 font-bold disabled:opacity-60">
              {account.on && !expired ? "Mudar prazo" : "Liberar"}
            </Botao>
            {account.on ? (
              <Botao type="button" onClick={() => apply(false)} disabled={pending} className="btn-glass min-h-11 rounded-2xl px-4 font-bold">
                Desligar
              </Botao>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Agenda automática: chave geral, gasto de modelo no mês e liberação conta a conta. */
export function AgendaIaCard({ enabled, monthMicros, accounts }: { enabled: boolean; monthMicros: number; accounts: AgentAccount[] }) {
  const [on, setOn] = useState(enabled);
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const found = term ? accounts.filter((a) => `${a.name} ${a.ownerEmail}`.toLowerCase().includes(term)) : accounts;
  const list = found.slice(0, SHOWN);

  function flip(next: boolean) {
    setOn(next);
    start(async () => {
      const res = await setAgentPlatformAdminAction({ on: next }).catch(() => null);
      if (!res?.ok) {
        setOn(!next);
        notify.error(res ? res.code : "NETWORK");
        return;
      }
      notify.success(next ? "Agenda automática ligada" : "Agenda automática desligada em todas as contas");
    });
  }

  return (
    <AdminBlock id="agenda-automatica" title="Agenda automática" icon="sparkles" tint="lavender">
      <AdminBlockBody>
        <div className="flex items-center justify-between gap-3">
          <span className="grid">
            <b>Chave geral</b>
            <span className="text-sm font-semibold text-muted">
              Desligada, a IA não responde em conta nenhuma. Gasto do mês: US$ {(monthMicros / 1_000_000).toFixed(2)}
            </span>
          </span>
          <Switch checked={on} onChange={flip} busy={pending} label="Chave geral da Agenda automática" />
        </div>
        <label className="relative">
          <span className="sr-only">Buscar conta por nome ou e-mail</span>
          <CampoBusca
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nome ou e-mail"
            icone={<Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />}
            className={`${adminInput} min-h-11 pl-11`}
          />
        </label>
      </AdminBlockBody>
      <ul className={`border-t border-line ${adminRows}`}>
        {list.map((a) => (
          <Row key={`${a.tenantId}:${a.on}:${a.until}`} account={a} />
        ))}
      </ul>
      <p className={!found.length || found.length > list.length ? "border-t border-line px-4 py-3 text-sm font-semibold text-muted" : "sr-only"} aria-live="polite">
        {!found.length
          ? "Nenhuma conta com esse nome ou e-mail."
          : found.length > list.length
            ? `Mostrando ${list.length} de ${found.length}. Busque para achar as outras.`
            : null}
      </p>
    </AdminBlock>
  );
}
