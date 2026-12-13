"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { IconTile } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { NUDGE_EXPIRING_DAYS, NUDGE_IDLE_DAYS } from "./package-nudge-rules";
import { savePackageNudge } from "./package-nudge-actions";
import { packageNudgeText } from "./package-text";

/**
 * Ajustes > Mensagens > grupo "Saldo do pacote": uma chave para o aviso automático das 10h e a prévia do texto.
 * Avisa quem ainda tem sessões e está parada há 30 dias ou perto de vencer; no máximo 1 aviso por pacote a cada 30 dias.
 */
export function PackageNudgeCard({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [pending, start] = useTransition();
  const preview = packageNudgeText({ firstName: "Ana", packageName: "Limpeza de pele", left: 3, expiresOn: "2027-02-12" });

  function save(next: boolean) {
    setOn(next);
    start(async () => {
      const res = await savePackageNudge({ on: next }).catch(() => null);
      if (!res?.ok) {
        setOn(!next);
        notify.error(res && !res.ok ? res.code : "UNKNOWN", () => save(next));
        return;
      }
      notify.success(next ? "Aviso do saldo do pacote ligado" : "Aviso do saldo do pacote desligado");
      router.refresh();
    });
  }

  return (
    <section aria-label="Saldo do pacote" className="glass min-w-0 overflow-hidden rounded-[1.75rem]">
      <header className="flex items-center gap-3 px-4 pb-2 pt-3">
        <IconTile name="sparkles" tint="pink" />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Saldo do pacote</h2>
          <p className="text-xs font-semibold text-muted">Lembra quem ainda tem sessões sobrando</p>
        </div>
      </header>
      <div className="grid gap-3 border-t border-line px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-bold">Aviso automático</p>
            <p className="text-sm font-semibold text-muted">
              {on
                ? `Às 10h o WhatsApp avisa quem está há ${NUDGE_IDLE_DAYS} dias sem usar ou vence em até ${NUDGE_EXPIRING_DAYS} dias.`
                : "Você manda o saldo quando quiser."}
            </p>
          </div>
          <Switch checked={on} busy={pending} onChange={save} label="Aviso automático do saldo do pacote" />
        </div>
        <p className="rounded-2xl bg-white/60 px-3 py-2 text-sm font-semibold">{preview}</p>
      </div>
    </section>
  );
}
