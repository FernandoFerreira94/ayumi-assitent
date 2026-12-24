import Link from "next/link";
import type { IconName, Tint } from "@/components/ui/Icon";
import { daysSince } from "../platform-rules";
import type { UsageRow } from "../usage-rules";
import { fmtShort } from "./format";
import { AdminBlock, AdminCount, adminRow, adminRows } from "./AdminBlock";

const MAX = 6;
const ago = (n: number) => (n === 0 ? "hoje" : n === 1 ? "ontem" : `há ${n} dias`);

function SalonCard({
  id,
  title,
  icon,
  tint,
  rows,
  empty,
  line,
  alert,
}: {
  id: string;
  title: string;
  icon: IconName;
  tint: Tint;
  rows: UsageRow[];
  empty: string;
  line: (r: UsageRow) => { sub: string; right: string };
  alert?: boolean;
}) {
  return (
    <AdminBlock
      id={id}
      title={title}
      icon={icon}
      tint={tint}
      aside={rows.length ? <AdminCount n={rows.length} /> : null}
      footer={
        rows.length > MAX ? (
          <Link href="/admin/uso" className="flex min-h-11 items-center font-bold text-primary-text underline-offset-4 hover:underline">
            Ver todos em Uso
          </Link>
        ) : null
      }
    >
      {rows.length ? (
        <ul className={adminRows}>
          {rows.slice(0, MAX).map((r) => {
            const l = line(r);
            return (
              <li key={r.tenantId} className={`flex items-center justify-between gap-3 ${adminRow}`}>
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`grid size-9 shrink-0 place-content-center rounded-full text-sm font-bold ${alert ? "bg-wait-bg text-wait" : "bg-soft text-primary-text"}`}
                  >
                    {r.salonName.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="grid min-w-0">
                    <span className="truncate font-bold">{r.salonName}</span>
                    <span className="truncate text-xs font-semibold text-muted">{l.sub}</span>
                  </span>
                </span>
                <span className={`shrink-0 text-sm font-bold tabular-nums ${alert ? "text-wait" : ""}`}>{l.right}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-4 font-semibold text-muted">{empty}</p>
      )}
    </AdminBlock>
  );
}

/** Salões que chegaram nos últimos 30 dias (já ligaram o WhatsApp? já agendam?). */
export function NewSalonsCard({ rows }: { rows: UsageRow[] }) {
  return (
    <SalonCard
      id="ov-new"
      title="Chegaram em 30 dias"
      icon="sparkles"
      tint="pink"
      rows={rows}
      empty="Nenhum estabelecimento novo no mês"
      line={(r) => ({
        sub: `${fmtShort(r.createdAt)} · ${r.whatsapp ? "WhatsApp ligado" : "sem WhatsApp"}`,
        right: `${r.apptsMonth} agend.`,
      })}
    />
  );
}

/** Salões sem uso há mais de 7 dias: risco de cancelar quando a cobrança chegar. */
export function IdleSalonsCard({ rows, now }: { rows: UsageRow[]; now: Date }) {
  return (
    <SalonCard
      id="ov-idle"
      title="Parados há 7+ dias"
      icon="clock"
      tint="orange"
      rows={rows}
      empty="Todos usaram nesta semana"
      alert
      line={(r) => ({
        sub: `Cadastro ${fmtShort(r.createdAt)}`,
        right: r.lastSeenAt ? ago(daysSince(r.lastSeenAt, now)) : "nunca usou",
      })}
    />
  );
}
