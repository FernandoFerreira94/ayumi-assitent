"use client";

import { lazy, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Reserva } from "@/components/ui/Reserva";
import type { RatingAsk } from "@/features/public-booking/rating";
import { rateVisitAction } from "./actions";
import { dayMonth } from "./dates";

const GlassRating = lazy(() => import("@/components/liquid-glass/glass-rating"));

/** "Como foi o atendimento?": um toque na estrela já grava, e dá para trocar enquanto a página está aberta. Só no vidro. */
export function VisitRating({ slug, visit }: { slug: string; visit: RatingAsk }) {
  const [stars, setStars] = useState(0);
  const saved = useRef(0);

  async function rate(next: number) {
    setStars(next);
    const res = await rateVisitAction(slug, visit.date, next).catch(() => null);
    if (res?.ok) {
      saved.current = next;
      return;
    }
    // Se ela já tocou em outra estrela, vale o toque novo
    setStars((now) => (now === next ? saved.current : now));
    notify.error(res && !res.ok ? res.code : "NETWORK", () => rate(next));
  }

  return (
    <div className="grid justify-items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 py-4 text-center">
      <div>
        <p className="font-bold">Como foi o atendimento?</p>
        <p className="text-sm font-semibold text-muted">
          {visit.service} · {dayMonth(visit.date)}
        </p>
      </div>
      <div className="min-h-14">
        <Reserva fallback={null}>
          {/* O kit usa estrelas de 36 px; aqui o alvo é de 44 */}
          <GlassRating aria-label="Como foi o atendimento?" value={stars} onValueChange={rate} className="h-14 [&_label]:size-11" />
        </Reserva>
      </div>
      <p role="status" className="min-h-5 text-sm font-semibold text-muted">
        {stars ? "Obrigado pela nota!" : "Toque em uma estrela"}
      </p>
    </div>
  );
}
