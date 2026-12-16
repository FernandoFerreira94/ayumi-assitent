"use client";

import { useState } from "react";
import type { Payout } from "@/features/team/payout";
import { money } from "../format";
import { periodLabel } from "../period";
import type { ClosingLine, ClosingRecord } from "../queries";
import { ClosingLines, closingPayCents, closingStatus } from "./ClosingCard";

/** Fechamentos anteriores (prancha 1c e 4b): uma linha por período; tocar abre as profissionais dele. */
export function PastClosings({
  closings,
  payouts,
  today,
  onPay,
}: {
  closings: ClosingRecord[];
  payouts: Record<string, Payout>;
  today: string;
  onPay: (line: ClosingLine) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (closings.length === 0) return null;
  return (
    <section aria-labelledby="fechamentos-anteriores" className="glass min-w-0 rounded-[1.75rem] px-3 py-3 md:px-5 md:py-4">
      <h2 id="fechamentos-anteriores" className="px-2 pb-1 text-sm font-bold uppercase tracking-wide text-muted md:px-0">
        Fechamentos anteriores
      </h2>
      <ul className="divide-y divide-line">
        {closings.map((c) => {
          const status = closingStatus(c);
          const opened = openId === c.id;
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-expanded={opened}
                onClick={() => setOpenId(opened ? null : c.id)}
                className="flex min-h-14 w-full items-center gap-3 px-2 py-2 text-left"
              >
                <span className="grid min-w-0 flex-1">
                  <b>{periodLabel(c.period, today)}</b>
                  <span className="text-sm font-semibold text-muted">
                    {money(closingPayCents(c))} · {c.lines.length} {c.lines.length === 1 ? "profissional" : "profissionais"}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${status.due ? "bg-wait-bg text-wait" : "bg-ok-bg text-ok"}`}
                >
                  {status.text}
                </span>
              </button>
              {opened ? <ClosingLines closing={c} payouts={payouts} today={today} onPay={onPay} /> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
