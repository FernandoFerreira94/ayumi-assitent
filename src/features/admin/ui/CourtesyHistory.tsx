import { IconTile } from "@/components/ui/Icon";
import type { CourtesyRow } from "../types";
import { fmtDate } from "./format";
import { courtesyLabel } from "../courtesy-rules";

const SOURCE: Record<CourtesyRow["source"], string> = {
  cancel_offer: "Tela de cancelar",
  admin: "Admin",
};

/** Histórico do detalhe do assinante: data, duração, origem e motivo de cada cortesia ou oferta aceita. */
export function CourtesyHistory({ rows }: { rows: CourtesyRow[] }) {
  return (
    <section aria-labelledby="courtesy-history">
      <h3 id="courtesy-history" className="flex items-center gap-2 pb-2 pt-5 text-base font-bold">
        <IconTile name="sparkles" tint="pink" /> Cortesias e ofertas
      </h3>
      {rows.length ? (
        <ul className="grid gap-2">
          {rows.map((r) => (
            <li key={r.id} className="grid gap-0.5 rounded-2xl border border-line px-4 py-3">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-bold">{courtesyLabel(r.days)}</span>
                <span className="text-xs font-semibold text-muted">{fmtDate(r.createdAt)}</span>
              </span>
              <span className="text-sm font-semibold text-muted">
                {r.source === "admin" ? (r.byYou ? "Admin · você" : "Admin") : SOURCE[r.source]}
                {r.reason ? ` · ${r.reason}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-muted">Nenhuma cortesia ainda.</p>
      )}
    </section>
  );
}
