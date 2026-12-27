"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { lockButtonLabel, lockPlugin, notifyConfirmFailed, type LockStatus } from "@/features/native/lock";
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
  const [busy, setBusy] = useState(false);

  async function enable() {
    const plugin = lockPlugin();
    if (!plugin) return onDone("skipped");
    setBusy(true);
    try {
      if ((await plugin.setOptions({ open: true, actions: true })).ok) onDone("on");
    } catch {
      notifyConfirmFailed();
    } finally {
      setBusy(false);
    }
  }

  return (
    <EntryScreen
      step="lock"
      title="Proteger o app"
      icon={{ name: "lock", tint: "lavender" }}
      how={
        <>
          <p>O celular confirma que é você ao abrir o app e antes de cancelar ou excluir.</p>
          <p>Você muda isso quando quiser em Ajustes.</p>
        </>
      }
      onSkip={() => onDone("skipped")}
      onBack={onBack}
      actions={
        <>
          <PrimaryButton onClick={() => void enable()} busy={busy}>
            <Icon name="lock" size={22} />
            {lockButtonLabel(kind)}
          </PrimaryButton>
          <LinkButton onClick={() => onDone("skipped")}>Agora não</LinkButton>
        </>
      }
    />
  );
}
