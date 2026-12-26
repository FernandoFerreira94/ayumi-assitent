"use client";

import { lazy, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Reserva } from "@/components/ui/Reserva";
import { likePlatformNotice } from "../actions";

const GlassLike = lazy(async () => {
  const [, m] = await Promise.all([import("@/components/ui/vidro-motor"), import("@/components/liquid-glass/glass-like")]);
  return m;
});

/** Coração do aviso, só no vidro. Sem número aqui: o total é do dono, em Admin > Avisos. */
export function CurtirAviso({ id, title, liked }: { id: string; title: string; liked: boolean }) {
  const [on, setOn] = useState(liked);

  async function toggle(next: boolean) {
    setOn(next);
    const res = await likePlatformNotice(id, next).catch(() => null);
    if (res?.ok) return;
    setOn(!next);
    notify.error(res && !res.ok ? res.code : "NETWORK", () => toggle(next));
  }

  return (
    <div className="mt-2 min-h-11">
      <Reserva fallback={null}>
        <GlassLike pressed={on} onPressedChange={toggle} label={`Curtir aviso: ${title}`} />
      </Reserva>
    </div>
  );
}
