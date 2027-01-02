"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { startOwnStudio } from "@/features/team/no-access-actions";

/** Quem ficou sem equipe começa o próprio estabelecimento, vazio, pelo primeiro acesso. */
export function StartOwnStudio() {
  const t = useTranslations("login");
  const [pending, setPending] = useState(false);
  async function start() {
    setPending(true);
    const res = await startOwnStudio().catch(() => null);
    // Recarrega de verdade: nada da tela anterior fica guardado
    if (res?.ok) return window.location.replace(res.data.to);
    notify.error(res ? res.code : "NETWORK");
    setPending(false);
  }
  return (
    <SubmitButton type="button" onClick={start} pending={pending} pendingLabel={t("criando")}>
      {t("semAcesso.criar")}
    </SubmitButton>
  );
}
