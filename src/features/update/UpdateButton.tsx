"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { RowContent } from "@/features/settings/SettingsList";
import { applyUpdate, fetchServerBuild } from "@/lib/update-check";
import { useTranslations } from "next-intl";

const CURRENT = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
/** Atualização manual (o app já se atualiza sozinho ao abrir; isto força a conferência na hora). */
export function UpdateButton() {
  const [busy, setBusy] = useState(false);
  const t = useTranslations("ajustes");

  async function check() {
    setBusy(true);
    const server = await fetchServerBuild();
    if (!server) {
      setBusy(false);
      return notify.error("NETWORK", check);
    }
    if (server === CURRENT) {
      setBusy(false);
      return notify.success(t("aparelho.naUltima"));
    }
    notify.loading(t("aparelho.nova"), t("aparelho.atualizando"));
    await applyUpdate();
  }

  return (
    <button type="button" onClick={check} disabled={busy} aria-busy={busy} aria-label={t("aparelho.verificarRotulo")} className="linha-solta">
      <RowContent
        grande
        icon="refresh"
        tint="lavender"
        title={t("aparelho.atualizacao")}
        status={t(busy ? "aparelho.verificando" : "aparelho.verificar")}
      />
    </button>
  );
}
