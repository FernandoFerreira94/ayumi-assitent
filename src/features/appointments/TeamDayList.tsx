import { Icon } from "@/components/ui/Icon";
import type { ServiceColor } from "@/features/services/catalog";
import { toInstant } from "@/lib/dates";
import type { PaymentView } from "./payment";
import type { Status } from "./schema";
import { teamCategory, type TeamCategory } from "./team-category";
import { duration, hhmm, type Span } from "./timeline";

type ListAppointment = Span & {
  id: string;
  clientName: string;
  serviceName: string;
  status: Status;
  /** Já formatado */
  price: string;
  priceCents: number;
  payment: PaymentView;
  cancelAskedAt?: Date | null;
  professionalId?: string | null;
};
type ListBlock = Span & { id: string; reason: string | null; professionalId?: string | null };

/** Borda da esquerda e selo por categoria. `!`: a borda do .glass fica fora das camadas do Tailwind. */
const TONE: Record<TeamCategory, { border: string; chip: string }> = {
  done: { border: "border-l-ok!", chip: "bg-ok-bg text-ok" },
  confirmed: { border: "border-l-read!", chip: "bg-read-bg text-read" },
  pending: { border: "border-l-wait!", chip: "bg-wait-bg text-wait" },
  signal: { border: "border-l-fail!", chip: "bg-fail-bg text-fail" },
  off: { border: "border-l-muted!", chip: "bg-line text-muted" },
};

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
  const now = new Date();
  const rows = [
    ...appointments.map((a) => ({
      ...a,
      title: a.clientName,
      line: `${a.serviceName} · ${duration(a)}`,
      spoken: a.serviceName,
      amount: a.price,
      category: teamCategory({ ...a, startsAt: toInstant(date, hhmm(a.start)) }, now),
    })),
    ...blocks.map((b) => ({ ...b, title: b.reason ?? "Bloqueado", line: "", spoken: "", amount: null, category: null })),
  ].sort((a, b) => a.start - b.start);

  if (!rows.length) return <p className="py-6 text-center text-sm font-semibold text-muted">Nenhum atendimento neste dia</p>;

  return (
    <ul className="grid grid-cols-1 gap-2">
      {rows.map((r) => {
        const who = r.professionalId ? pro.get(r.professionalId) : undefined;
        const where = who ? `com ${who.label}` : "estabelecimento todo";
        const tone = r.category ? TONE[r.category.key] : null;
        const label = [hhmm(r.start), r.title, r.spoken, where, r.category?.text.toLowerCase()];
        return (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              data-appointment={r.id}
              data-category={r.category?.key}
              aria-label={label.filter(Boolean).join(", ")}
              className={`glass flex min-h-14 w-full items-start gap-3 rounded-2xl px-3.5 py-2.5 text-left ${tone ? `border-l-[5px]! ${tone.border}` : ""}`}
            >
              <span className="w-11 shrink-0 tabular-nums">
                <b className="block text-sm">{hhmm(r.start)}</b>
                <span className="block text-xs font-semibold text-muted">{hhmm(r.end)}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <b className="truncate text-[15px]">{r.title}</b>
                  {r.amount ? <b className="shrink-0 text-sm tabular-nums">{r.amount}</b> : null}
                </span>
                {r.line ? <span className="block truncate text-xs font-semibold text-muted">{r.line}</span> : null}
                <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {r.category && tone ? (
                    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${tone.chip}`}>
                      {r.category.key === "done" ? <Icon name="check" size={14} /> : null}
                      {r.category.text}
                    </span>
                  ) : null}
                  <span
                    className="ml-auto max-w-full truncate text-xs font-bold"
                    style={who ? { color: `var(--svc-${who.color}-ink)` } : undefined}
                  >
                    {who ? `● ${who.label}` : "Todas"}
                  </span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
