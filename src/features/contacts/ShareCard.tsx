"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Switch } from "@/components/ui/Switch";
import { ImportSheet } from "./ImportSheet";
import { stopSharing } from "./share-actions";
import type { ShareStatus } from "./share-rules";

/** Meu perfil da profissional: o que ela compartilhou, trazer mais ou desligar. */
export function ShareCard({ status, imported, when }: { status: ShareStatus; imported: number; when: string | null }) {
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const on = status === "shared";

  async function turnOff() {
    setBusy(true);
    const res = await stopSharing().catch(() => null);
    setBusy(false);
    if (!res?.ok) return notify.error(res ? res.code : "NETWORK", () => void turnOff());
    notify.success("Compartilhamento desligado");
    router.refresh();
  }

  const summary =
    imported > 0 && when
      ? `Você trouxe ${imported === 1 ? "1 cliente" : `${imported} clientes`} em ${when}`
      : "Você ainda não trouxe clientes";

  return (
    <section aria-label="Compartilhar meus contatos" className="grid gap-3">
      <div className="glass grid gap-3 rounded-[1.75rem] p-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-bold">Compartilhar meus contatos</h2>
            <p className="text-sm font-semibold text-muted">{summary}</p>
          </div>
          <Switch
            label="Compartilhar meus contatos"
            checked={on}
            busy={busy}
            onChange={(next) => (next ? setPicking(true) : void turnOff())}
          />
        </div>
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="min-h-12 rounded-full bg-soft px-4 font-bold text-primary-text"
        >
          {imported > 0 ? "Trazer mais contatos" : "Escolher contatos"}
        </button>
      </div>
      <p className="px-1 text-sm font-semibold text-muted">
        Ao desligar, o salão não pede mais seus contatos. Clientes já trazidos continuam no salão, porque podem ter
        horários marcados.
      </p>
      <ImportSheet
        preselect={false}
        trigger={false}
        open={picking}
        onOpenChange={setPicking}
        onImported={() => router.refresh()}
      />
    </section>
  );
}
