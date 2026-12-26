"use client";

import { notify } from "@/components/feedback/toast";
import { Dot } from "@/features/team/Dot";
import { formatBRL } from "@/lib/dates";
import { transferToSalon } from "./actions";
import type { ProLite } from "./by-professional";
import { formatDuration, type CatalogService } from "./catalog";
import { orOffline } from "@/lib/or-offline";

/** Serviços próprios de uma profissional, só para consulta da dona e da gerente. */
export function OwnedServices({
  owner,
  services,
  canTransfer,
  showRevenue,
}: {
  owner: ProLite;
  services: CatalogService[];
  canTransfer: boolean;
  showRevenue: boolean;
}) {
  const rents = owner.bond === "rent";

  async function transfer(s: CatalogService) {
    const res = await orOffline(transferToSalon(s.id));
    if (!res.ok) return notify.error(res.code);
    notify.success("Serviço do estabelecimento", `${s.name} agora é feito por ${owner.name}`);
  }

  return (
    <section className="grid gap-2">
      <h2 className="flex items-center gap-2 text-sm font-bold">
        <Dot name={owner.name} color={owner.color} size="sm" />
        <span>{rents ? `Da ${owner.name} · aluguel` : `Da ${owner.name}`}</span>
        {rents ? (
          <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-primary-text">ela gerencia</span>
        ) : null}
      </h2>
      <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
        {services.map((s) => (
          <li key={s.id} className="grid gap-2 border-t border-line px-3 py-2.5 first:border-t-0">
            <div className={`flex items-center gap-2.5 ${s.bookable ? "" : "opacity-45"}`}>
              <span className="h-9 w-2.5 rounded-md" style={{ background: `var(--svc-${s.color})` }} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[15px]">{s.name}</b>
                <span className="text-xs font-semibold text-muted">
                  {formatDuration(s.durationMin)}
                  {s.bookable ? "" : " · pausado"}
                </span>
              </span>
              {showRevenue ? <span className="hidden text-xs font-semibold text-muted lg:block">receita: dela</span> : null}
              <span className="text-sm font-bold tabular-nums">{formatBRL(s.priceCents)}</span>
            </div>
            {!rents && canTransfer ? (
              <button
                type="button"
                onClick={() => transfer(s)}
                className="min-h-11 justify-self-start rounded-full bg-soft px-4 text-xs font-bold text-primary-text"
              >
                Passar para o estabelecimento
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
