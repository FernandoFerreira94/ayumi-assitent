"use client";

import Link from "next/link";
import { useState } from "react";
import { Dot } from "@/features/team/Dot";
import { settlementOf, type SettlementSide } from "../core";
import type { ProRow } from "../load";
import { ProSheet, proName } from "./ProSheet";
import { BOND_LABEL, OccBar, brl, pct } from "./Stat";

/** Acerto do período: quanto pagar a ela ou receber dela (aluguel). Sem acerto (a dona, saldo zero): null. */
function settlement(p: ProRow): { value: string; label: SettlementSide } | null {
  const s = settlementOf(p.balanceCents, p.direction);
  return s?.side ? { value: brl(s.cents), label: s.side } : null;
}

/** Acerto na tabela (também na página de impressão). */
export function Settlement({ p }: { p: ProRow }) {
  const s = settlement(p);
  if (!s) return <span className="text-muted">—</span>;
  return (
    <b className={s.label === "a receber" ? "text-ok" : ""}>
      {s.value} <span className="text-xs font-semibold">{s.label}</span>
    </b>
  );
}

/**
 * Por profissional (prancha telas 2 e 4): no celular uma linha por profissional; no tablet/desktop uma tabela
 * (a gerente sem Recebido, Vínculo e Acerto). Tocar abre a folha dela.
 */
export function ProList({
  pros,
  seeMoney,
  owner,
  period,
}: {
  pros: ProRow[];
  seeMoney: boolean;
  owner: boolean;
  /** Período carregado: o "Ver atendimentos" da folha lista só esse intervalo. */
  period: { from: string; to: string };
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const show = (id: string) => {
    setOpenId(id);
    setOpen(true);
  };
  const current = pros.find((p) => p.professionalId === openId) ?? null;

  return (
    <section aria-labelledby="por-profissional" className="glass min-w-0 rounded-[1.75rem] px-3 py-3 md:px-5 md:py-4">
      <div className="flex items-center justify-between px-2 pb-1 md:px-0">
        <h2 id="por-profissional" className="text-sm font-bold uppercase tracking-wide text-muted">
          Por profissional
        </h2>
        <Link href="/equipe" className="flex min-h-11 items-center px-2 text-sm font-bold text-primary-text">
          Equipe ›
        </Link>
      </div>

      {/* Celular: lista */}
      <ul aria-label="Por profissional" className="divide-y divide-line md:hidden">
        {pros.map((p) => {
          const s = settlement(p);
          return (
            <li key={p.professionalId}>
              <button
                type="button"
                onClick={() => show(p.professionalId)}
                className="flex min-h-16 w-full items-center gap-3 px-2 py-3 text-left"
              >
                <Dot name={p.name} color={p.color} />
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="flex items-center gap-2">
                    <b className="truncate">{proName(p, owner)}</b>
                    {seeMoney && p.bond === "rent" && !p.isOwner ? (
                      <span className="rounded-full bg-ok-bg px-2 py-0.5 text-xs font-bold text-ok">aluguel</span>
                    ) : null}
                  </span>
                  {seeMoney ? (
                    <span className="truncate text-sm font-semibold text-muted">
                      {p.appointments} atend.{p.occupancyPct != null ? ` · ${p.occupancyPct}% ocupada` : ""}
                    </span>
                  ) : null}
                  <OccBar value={p.occupancyPct} />
                </span>
                <span className="grid shrink-0 text-right">
                  {seeMoney ? (
                    <>
                      <b className={`tabular-nums ${s?.label === "a receber" ? "text-ok" : ""}`}>{s ? s.value : "—"}</b>
                      <span className="text-xs font-semibold text-muted">{s?.label ?? ""}</span>
                    </>
                  ) : (
                    <>
                      <b className="tabular-nums">{pct(p.occupancyPct)}</b>
                      <span className="text-xs font-semibold text-muted">{p.appointments} atend.</span>
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {/* Tablet e desktop: tabela */}
      <table className="hidden w-full text-left text-sm md:table">
        <thead>
          <tr className="text-xs font-bold uppercase tracking-wide text-muted">
            <th className="py-3 pr-3">Profissional</th>
            <th className="px-3 py-3 text-right">Atend.</th>
            <th className="px-3 py-3">Ocupação</th>
            {seeMoney ? <th className="px-3 py-3 text-right">Recebido</th> : null}
            {seeMoney ? <th className="px-3 py-3">Vínculo</th> : null}
            {seeMoney ? <th className="py-3 pl-3 text-right">Acerto</th> : null}
          </tr>
        </thead>
        <tbody>
          {pros.map((p) => (
            <tr
              key={p.professionalId}
              className="cursor-pointer border-t border-line font-semibold hover:bg-soft/50"
              onClick={() => show(p.professionalId)}
            >
              <td className="py-2 pr-3">
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-3 text-left font-bold"
                  onClick={(e) => {
                    e.stopPropagation();
                    show(p.professionalId);
                  }}
                >
                  <Dot name={p.name} color={p.color} size="sm" />
                  {proName(p, owner)}
                </button>
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{p.appointments}</td>
              <td className="px-3 py-2">
                <span className="flex items-center gap-2 tabular-nums">
                  <span className="w-14">
                    <OccBar value={p.occupancyPct} />
                  </span>
                  {pct(p.occupancyPct)}
                </span>
              </td>
              {seeMoney ? (
                <td className="px-3 py-2 text-right tabular-nums">
                  {p.receivedCents != null ? brl(p.receivedCents) : <span className="text-muted">—</span>}
                </td>
              ) : null}
              {seeMoney ? (
                <td className="px-3 py-2 text-muted">{p.isOwner ? "Responsável" : BOND_LABEL[p.bond]}</td>
              ) : null}
              {seeMoney ? (
                <td className="py-2 pl-3 text-right tabular-nums">
                  <Settlement p={p} />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>

      <ProSheet pro={current} open={open} onOpenChange={setOpen} seeMoney={seeMoney} owner={owner} period={period} />
    </section>
  );
}
