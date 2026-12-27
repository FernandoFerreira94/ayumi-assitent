import { Icon } from "@/components/ui/Icon";
import type { ServiceColor } from "@/features/services/catalog";
import { toInstant } from "@/lib/dates";
import type { Status } from "./schema";
import { statusLabel } from "./status-label";
import { hhmm, type Span } from "./timeline";

type ListAppointment = Span & {
  id: string;
  clientName: string;
  serviceName: string;
  status: Status;
  payment: { requestedCents: number | null; paidCents: number };
  professionalId?: string | null;
};
type ListBlock = Span & { id: string; reason: string | null; professionalId?: string | null };

/**
 * "Todas" no celular (sem largura para colunas): o dia em uma lista por horário, com quem atende na cor dela.
 * Bloqueios entram junto, senão não haveria como abrir e remover um bloqueio nesta visão.
 */
export function TeamDayList({
  date,
  appointments,
  blocks,
  columns,
  onOpen,
}: {
  date: string;
  appointments: ListAppointment[];
  blocks: ListBlock[];
  columns: { id: string; label: string; color: ServiceColor }[];
  onOpen: (id: string) => void;
}) {
  const pro = new Map(columns.map((c) => [c.id, c]));
  const rows = [
    ...appointments.map((a) => ({
      ...a,
      title: a.clientName,
      line: `${a.serviceName} · ${
        statusLabel(
          {
            status: a.status,
            startsAt: toInstant(date, hhmm(a.start)),
            depositRequestedCents: a.payment.requestedCents,
            paidCents: a.payment.paidCents,
          },
          new Date(),
          true,
        ).text
      }`,
      spoken: a.serviceName,
      done: a.status === "done",
    })),
    ...blocks.map((b) => ({ ...b, title: b.reason ?? "Bloqueado", line: `Até ${hhmm(b.end)}`, spoken: "", done: false })),
  ].sort((a, b) => a.start - b.start);

  if (!rows.length) return <p className="py-6 text-center text-sm font-semibold text-muted">Nenhum atendimento neste dia</p>;

  return (
    <ul className="grid grid-cols-1 gap-2">
      {rows.map((r) => {
        const who = r.professionalId ? pro.get(r.professionalId) : undefined;
        const where = who ? `com ${who.label}` : "estabelecimento todo";
        const label = [hhmm(r.start), r.title, r.spoken, where, r.done ? "concluído" : ""];
        return (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              data-appointment={r.id}
              aria-label={label.filter(Boolean).join(", ")}
              // `!`: a borda do .glass fica fora das camadas do Tailwind e venceria a classe
              className={`glass flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left ${r.done ? "border-ok!" : ""}`}
            >
              <b className="w-12 shrink-0 text-sm tabular-nums">{hhmm(r.start)}</b>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[15px]">{r.title}</b>
                <span className="flex min-w-0 items-center gap-1 text-xs font-semibold text-muted">
                  {r.done ? <Icon name="check" size={14} className="text-ok" /> : null}
                  <span className="truncate">{r.line}</span>
                </span>
              </span>
              <span
                className="max-w-[35%] shrink-0 truncate text-xs font-bold"
                style={who ? { color: `var(--svc-${who.color}-ink)` } : undefined}
              >
                {who ? `● ${who.label}` : "Todas"}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
