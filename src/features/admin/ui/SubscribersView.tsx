"use client";

import Link from "next/link";
import { lazy, useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { CampoLista } from "@/components/ui/CampoLista";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { useGlass } from "@/features/glass/useGlass";
import { filterSubscribers, sortSubscribers, TABS, type SortKey, type Tab } from "../filters";
import type { OverviewRow, PaymentMethod, PlanKind } from "../types";
import { fmtShort, formatBRL, METHOD_LABEL } from "./format";
import { StatusBadge } from "./StatusBadge";
import { adminFigure, adminInput } from "./styles";
import { AdminBlock, AdminBlockBody, AdminCount, adminRow, adminRows } from "./AdminBlock";
import { Reserva } from "@/components/ui/Reserva";

const select =
  "min-h-11 rounded-2xl border-[1.5px] border-line bg-surface px-3 text-base font-semibold focus:border-primary focus:outline-none";
/** Em vidro, listas com mais de 20 viram páginas de 10. */
const POR_PAGINA = 10;
const COM_PAGINAS = 20;
const Paginas = lazy(() => import("./Paginas").then((m) => ({ default: m.Paginas })));

const href = (id: string) => `/admin/assinantes?salao=${encodeURIComponent(id)}`;

function dueText(r: OverviewRow) {
  if (r.status === "past_due") return `${r.daysPastDue} dias de atraso`;
  if (r.status === "trialing") return `Teste até ${fmtShort(r.trialEndsAt)}`;
  if (r.nextDueAt) return `Vence ${fmtShort(r.nextDueAt)}`;
  return "—";
}

/** Vencimento com desenho: alerta vermelho no atraso, brilho no teste, calendário no resto. */
function Due({ r }: { r: OverviewRow }) {
  const late = r.status === "past_due";
  return (
    <span className={`inline-flex items-center gap-1.5 ${late ? "font-bold text-fail" : "font-semibold text-muted"}`}>
      {r.status === "past_due" || r.status === "trialing" || r.nextDueAt ? (
        <Icon name={late ? "alert" : r.status === "trialing" ? "sparkles" : "calendar"} size={15} />
      ) : null}
      {dueText(r)}
    </span>
  );
}

/** Lista de salões: abas por situação, filtros, busca local e ordem. Tocar num salão abre o detalhe (?salao=). */
export function SubscribersView({ rows }: { rows: OverviewRow[] }) {
  const [tab, setTab] = useState<Tab>("todos");
  const [kind, setKind] = useState<PlanKind | "">("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("salao");

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.id, filterSubscribers(rows, { tab: t.id }).length])), [rows]);
  const list = useMemo(
    () => sortSubscribers(filterSubscribers(rows, { tab, kind: kind || undefined, method: method || undefined, q }), sort),
    [rows, tab, kind, method, q, sort],
  );

  // Mudou a aba, o filtro, a busca ou a ordem: a página guardada era de outra lista, e volta à primeira
  const view = [tab, kind, method, q, sort].join("|");
  const [at, setAt] = useState({ view, page: 1 });
  const paged = useGlass() && list.length > COM_PAGINAS;
  const pages = Math.ceil(list.length / POR_PAGINA);
  const page = at.view === view ? Math.min(at.page, pages) : 1;
  const from = (page - 1) * POR_PAGINA;
  const shown = paged ? list.slice(from, from + POR_PAGINA) : list;

  return (
    <AdminBlock id="assinaturas" title="Assinaturas" icon="users" tint="blue" aside={<AdminCount n={rows.length} />}>
      <div role="tablist" aria-label="Situação" className="admin-chips flex gap-1 overflow-x-auto border-b border-line p-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-base font-bold text-muted aria-selected:bg-primary aria-selected:text-on-primary"
          >
            {t.label}
            <span className="rounded-full bg-bg px-2 text-xs font-bold text-fg tabular-nums">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      <AdminBlockBody className="sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <label className="relative">
          <span className="sr-only">Buscar estabelecimento ou responsável</span>
          <CampoBusca
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar estabelecimento ou responsável"
            icone={<Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />}
            className={`${adminInput} min-h-11 pl-11`}
          />
        </label>
        <label>
          <span className="sr-only">Tipo de plano</span>
          <CampoLista<PlanKind | "">
            ariaLabel="Tipo de plano"
            value={kind}
            onChange={setKind}
            className={`${select} w-full`}
            opcoes={[
              { value: "", label: "Todos os planos" },
              { value: "individual", label: "Individual" },
              { value: "empresa", label: "Empresa" },
            ]}
          />
        </label>
        <label>
          <span className="sr-only">Forma de pagamento</span>
          <CampoLista<PaymentMethod | "">
            ariaLabel="Forma de pagamento"
            value={method}
            onChange={setMethod}
            className={`${select} w-full`}
            opcoes={[
              { value: "", label: "Cartão e Pix" },
              { value: "card", label: "Cartão" },
              { value: "pix", label: "Pix" },
            ]}
          />
        </label>
        <label>
          <span className="sr-only">Ordenar por</span>
          <CampoLista<SortKey>
            ariaLabel="Ordenar por"
            value={sort}
            onChange={setSort}
            className={`${select} w-full`}
            opcoes={[
              { value: "salao", label: "Ordem: estabelecimento" },
              { value: "valor", label: "Ordem: maior valor" },
              { value: "vencimento", label: "Ordem: vencimento" },
              { value: "atraso", label: "Ordem: mais atrasado" },
            ]}
          />
        </label>
      </AdminBlockBody>

      <p className="border-t border-line px-4 py-2 text-sm font-semibold text-muted" aria-live="polite">
        {list.length} {list.length === 1 ? "estabelecimento" : "estabelecimentos"}
        {paged ? `, mostrando de ${from + 1} a ${from + shown.length}` : ""}
      </p>

      {!list.length ? (
        <p className="border-t border-line p-4 font-semibold text-muted">Nenhum estabelecimento aqui. Mude a aba, os filtros ou a busca.</p>
      ) : (
        <>
          <ul className={`border-t border-line lg:hidden ${adminRows}`}>
            {shown.map((r) => (
              <li key={r.tenantId}>
                <Link
                  href={href(r.tenantId)}
                  scroll={false}
                  className={`grid grid-cols-1 gap-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${adminRow}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold">{r.salonName}</span>
                    <StatusBadge status={r.status} />
                  </span>
                  <span className="text-sm font-semibold text-muted">
                    {r.planName} · {r.paymentMethod ? METHOD_LABEL[r.paymentMethod] : "sem pagamento"}
                  </span>
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                    <Due r={r} />
                    <span className="text-muted">
                      <strong className={`${adminFigure} text-lg ${r.mrrCents ? "text-primary-text" : "text-muted"}`}>{formatBRL(r.mrrCents)}</strong>/mês
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto border-t border-line lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-bg text-xs font-bold uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3">Estabelecimento</th>
                  <th scope="col" className="px-4 py-3">Plano</th>
                  <th scope="col" className="px-4 py-3">Situação</th>
                  <th scope="col" className="px-4 py-3">Pagamento</th>
                  <th scope="col" className="px-4 py-3">Vencimento</th>
                  <th scope="col" className="px-4 py-3 text-right">MRR</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.tenantId} className="border-b border-line last:border-0 hover:bg-soft/60">
                    <td className="px-4 py-2">
                      <Link href={href(r.tenantId)} scroll={false} className="grid min-h-11 content-center font-bold hover:text-primary-text focus-visible:outline-2 focus-visible:outline-primary">
                        {r.salonName}
                        <span className="text-xs font-semibold text-muted">{r.ownerName}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-2 font-semibold">
                      {r.planName}
                      {r.planKind === "empresa" ? <span className="block text-xs text-muted">{r.seats} profissionais</span> : null}
                    </td>
                    <td className="px-4 py-2"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-2 font-semibold">{r.paymentMethod ? METHOD_LABEL[r.paymentMethod] : "—"}</td>
                    <td className="px-4 py-2">
                      <Due r={r} />
                    </td>
                    <td className={`px-4 py-2 text-right text-base ${adminFigure} ${r.mrrCents ? "text-primary-text" : "text-muted"}`}>
                      {formatBRL(r.mrrCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {paged ? (
            <div className="min-h-17 border-t border-line">
              <Reserva fallback={null}>
                <Paginas total={pages} page={page} onPage={(p) => setAt({ view, page: p })} />
              </Reserva>
            </div>
          ) : null}
        </>
      )}
    </AdminBlock>
  );
}
