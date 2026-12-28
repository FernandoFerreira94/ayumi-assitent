"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { orOffline } from "@/lib/or-offline";
import { giveBackAction, takeOverAction } from "../conversation-actions";

/** Topo da conversa com a Agenda automática ligada: quem está respondendo e o botão que troca. */
export function AgentBar({ clientId, attending, onChanged }: { clientId: string; attending: "ai" | "human"; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const byAi = attending === "ai";
  async function swap() {
    setBusy(true);
    const res = await orOffline((byAi ? takeOverAction : giveBackAction)(clientId));
    if (res.ok) await onChanged();
    else notify.error(res.code);
    setBusy(false);
  }
  return (
    <div className="px-3 pt-2">
      <div data-glass-host="" className="glass relative flex min-h-12 items-center gap-2 rounded-2xl py-1 pr-1 pl-3">
        <GlassFill kind="clear" parado />
        <Icon name={byAi ? "sparkles" : "users"} size={18} className="shrink-0 text-primary-text" />
        <span role="status" className="min-w-0 flex-1 text-sm font-bold">
          {byAi ? "IA atendendo" : "Você está atendendo"}
        </span>
        <Botao data-ajuda={byAi ? "assumir-conversa" : "devolver-ia"} type="button" onClick={() => void swap()} disabled={busy} aria-busy={busy} className="btn-tint min-h-11 shrink-0 rounded-xl px-3 text-sm font-bold">
          {byAi ? "Assumir conversa" : "Devolver para a IA"}
        </Botao>
      </div>
    </div>
  );
}
