"use client";

import { Capacitor } from "@capacitor/core";
import { useTranslations } from "next-intl";
import { notify } from "@/components/feedback/toast";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { lockPlugin, type LockStatus } from "@/features/native/lock";
import { EntryScreen, LinkButton, PrimaryButton } from "./EntryScreen";

/** "Proteger o app": um toque liga as duas opções e o próprio celular confirma a pessoa. */
export function LockScreen({
  kind,
  onBack,
  onDone,
}: {
  kind: LockStatus["kind"];
  onBack?: () => void;
  onDone: (r: "on" | "skipped") => void;
}) {
  const t = useTranslations("entrada");
  const [busy, setBusy] = useState(false);
  const button =
    kind === "face" || kind === "touch" ? kind : Capacitor.getPlatform?.() === "android" ? "digital" : "outro";

  async function enable() {
    const plugin = lockPlugin();
    if (!plugin) return onDone("skipped");
    setBusy(true);
    try {
      if ((await plugin.setOptions({ open: true, actions: true })).ok) onDone("on");
    } catch {
      notify.problem(t("bloqueio.falhou"), t("bloqueio.falhouTexto"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <EntryScreen
      step="lock"
      title={t("bloqueio.titulo")}
      pose="cena"
      humor="happy"
      how={
        <>
          <p>{t("bloqueio.como1")}</p>
          <p>{t("bloqueio.como2")}</p>
        </>
      }
      onSkip={() => onDone("skipped")}
      onBack={onBack}
      actions={
        <>
          <PrimaryButton onClick={() => void enable()} busy={busy}>
            <Icon name="lock" size={22} />
            {t(`bloqueio.${button}`)}
          </PrimaryButton>
          <LinkButton onClick={() => onDone("skipped")}>{t("agoraNao")}</LinkButton>
        </>
      }
    />
  );
}
