import { EmptyState } from "@/components/feedback/EmptyState";
import { Icon } from "@/components/ui/Icon";
import type { UsageRow } from "../usage-rules";
import { AccountPlanSelect } from "./AccountPlanSelect";
import { fmtDate } from "./format";
import { adminFigure } from "./styles";

/** WhatsApp com desenho e cor: verde ligado, cinza desligado (texto sempre junto). */
function Whats({ on }: { on: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${on ? "text-ok" : "text-muted"}`}>
      <Icon name={on ? "checkCircle" : "wifiOff"} size={16} />
      {on ? "Conectado" : "Desligado"}
    </span>
  );
}

function Seen({ s }: { s: { text: string; stale: boolean } }) {
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${s.stale ? "text-fail" : "text-ok"}`}>
      <Icon name={s.stale ? "alert" : "clock"} size={14} />
      {s.text}
    </span>
  );
}

const DAY = 86_400_000;

function seen(d: Date | null, now: Date): { text: string; stale: boolean } {
  if (!d) return { text: "Nunca", stale: true };
  const days = Math.floor((now.getTime() - d.getTime()) / DAY);
  if (days <= 0) return { text: "Hoje", stale: false };
  if (days === 1) return { text: "Ontem", stale: false };
  return { text: `Há ${days} dias`, stale: days > 7 };
}

const num = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

/** Uso por salão (dados reais). Cartões no celular, tabela a partir de 1024 px. */
export function UsageTable({ rows, now }: { rows: UsageRow[]; now: Date }) {
  if (!rows.length) return <EmptyState icon="users" title="Nenhum estabelecimento cadastrado ainda" />;
  return (
    <>
      <ul className="grid gap-2 lg:hidden">
        {rows.map((r) => {
          const s = seen(r.lastSeenAt, now);
          return (
            <li key={r.tenantId} className="grid gap-1 rounded-2xl border border-line bg-surface p-4">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-bold">{r.salonName}</span>
                <span className="shrink-0 text-xs">
                  <Seen s={s} />
                </span>
              </span>
              <span className="text-sm font-semibold text-muted">
                {r.ownerName ?? "Sem nome"} · desde {fmtDate(r.createdAt)}
              </span>
              <span className="text-sm">
                <Whats on={r.whatsapp} />
              </span>
              <AccountPlanSelect key={r.plan} tenantId={r.tenantId} name={r.salonName} plan={r.plan} />
              <span className="flex flex-wrap gap-x-3 text-sm font-semibold text-muted">
                <span><strong className={`${adminFigure} text-base text-primary-text`}>{num(r.apptsMonth)}</strong> agendamentos ({num(r.apptsCreatedMonth)} criados)</span>
                <span><strong className={`${adminFigure} text-base text-fg`}>{num(r.systemMsgsMonth)}</strong> msgs do sistema</span>
                {r.phoneMsgsMonth > 0 && <span className="text-muted">{num(r.phoneMsgsMonth)} pelo celular</span>}
                <span><strong className={`${adminFigure} text-base text-fg`}>{num(r.clients)}</strong> clientes</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto rounded-3xl border border-line bg-surface lg:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Uso por estabelecimento neste mês</caption>
          <thead className="border-b border-line bg-bg text-xs font-bold uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-3">Estabelecimento</th>
              <th scope="col" className="px-4 py-3">Plano</th>
              <th scope="col" className="px-4 py-3">Último uso</th>
              <th scope="col" className="px-4 py-3">WhatsApp</th>
              <th scope="col" className="px-4 py-3 text-right">Clientes</th>
              <th scope="col" className="px-4 py-3 text-right">Agendados (mês)</th>
              <th scope="col" className="px-4 py-3 text-right">Criados (mês)</th>
              <th scope="col" className="px-4 py-3 text-right">Enviadas pelo sistema (mês)</th>
              <th scope="col" className="px-4 py-3 text-right">Pelo celular</th>
              <th scope="col" className="px-4 py-3 text-right">Recebidas (mês)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const s = seen(r.lastSeenAt, now);
              return (
                <tr key={r.tenantId} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <span className="block font-bold">{r.salonName}</span>
                    <span className="text-xs font-semibold text-muted">
                      {r.ownerName ?? "Sem nome"} · desde {fmtDate(r.createdAt)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <AccountPlanSelect key={r.plan} tenantId={r.tenantId} name={r.salonName} plan={r.plan} />
                  </td>
                  <td className="px-4 py-3">
                    <Seen s={s} />
                  </td>
                  <td className="px-4 py-3">
                    <Whats on={r.whatsapp} />
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{num(r.clients)}</td>
                  <td className={`px-4 py-3 text-right text-base text-primary-text ${adminFigure}`}>{num(r.apptsMonth)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-muted">{num(r.apptsCreatedMonth)}</td>
                  <td className={`px-4 py-3 text-right text-base ${adminFigure}`}>{num(r.systemMsgsMonth)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-muted">{num(r.phoneMsgsMonth)}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{num(r.msgsInMonth)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
