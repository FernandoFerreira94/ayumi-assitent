"use client";

import { useState } from "react";
import { signOutAndReload } from "./SignOutButton";
import { useTranslations } from "next-intl";

/** "Sair da conta" direto, para telas sem o menu: ninguém fica preso numa conta que não abre. */
export function LeaveAccount() {
  const [busy, setBusy] = useState(false);
  const t = useTranslations("menu");
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        if (!(await signOutAndReload())) setBusy(false);
      }}
      className="mx-auto block min-h-11 rounded-full px-4 text-sm font-bold text-muted disabled:opacity-70"
    >
      {t(busy ? "sair.saindo" : "sair.conta")}
    </button>
  );
}
