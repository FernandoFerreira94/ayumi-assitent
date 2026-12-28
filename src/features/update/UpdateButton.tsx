"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { RowContent } from "@/features/settings/SettingsList";
import { applyUpdate, fetchServerBuild } from "@/lib/update-check";

const CURRENT = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
/** Atualização manual (o app já se atualiza sozinho ao abrir; isto força a conferência na hora). */
export function UpdateButton() {
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    const server = await fetchServerBuild();
    if (!server) {
      setBusy(false);
      return notify.error("NETWORK", check);
    }
    if (server === CURRENT) {
      setBusy(false);
      return notify.success("Você já está na versão mais recente");
    }
    notify.loading("Nova versão encontrada", "Atualizando…");
    await applyUpdate();
  }

  return (
    <button type="button" onClick={check} disabled={busy} aria-busy={busy} aria-label="Verificar atualização" className="linha-solta">
      <RowContent
        grande
        icon="refresh"
        tint="lavender"
        title="Atualização do app"
        status={busy ? "Verificando…" : "Verificar se há versão nova"}
      />
    </button>
  );
}
