"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Pergunta } from "@/components/ui/Pergunta";
import { apagarConversas } from "@/features/conversa/guardado";
import { useGlass } from "@/features/glass/useGlass";
import { unlinkDeviceOnSignOut } from "@/features/native/device-link";
import { resetLock } from "@/features/native/lock";
import { setLeaving } from "@/features/native/widget-core";
import { disablePushOnSignOut } from "@/features/push/enable";
import { authClient } from "@/lib/auth-client";
import { useTranslations } from "next-intl";

/**
 * Sai da conta e recarrega no /login. Recarrega de verdade em vez de navegar pelo app: com cacheComponents o Next
 * guarda as telas anteriores escondidas (com o menu <dialog> ainda modal, que travava o login, e os dados da conta
 * que saiu). O reload zera tudo e a próxima conta começa limpa. Devolve false (e avisa) se a rede falhar.
 */
export async function signOutAndReload(): Promise<boolean> {
  // Antes de sair (ainda logada): o aviso deste aparelho não fica preso ao estúdio
  await Promise.all([disablePushOnSignOut(), unlinkDeviceOnSignOut()]);
  const res = await authClient.signOut().catch(() => null);
  if (!res || res.error) {
    setLeaving(false);
    notify.error("NETWORK");
    return false;
  }
  // Só depois de sair de verdade: se a saída falha, a conta segue aberta e protegida
  await resetLock();
  apagarConversas();
  window.location.replace("/login");
  return true;
}

/** Fica no fim do menu, em rosa, e pede confirmação antes de sair. */
export function SignOutButton() {
  const [asking, setAsking] = useState(false);
  const t = useTranslations("menu");
  const [busy, setBusy] = useState(false);
  const glass = useGlass();
  async function leave() {
    setBusy(true);
    if (!(await signOutAndReload())) setBusy(false);
  }

  if (!asking || glass) {
    return (
      <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="flex min-h-11 items-center gap-3 rounded-2xl px-2.5 text-[15px] font-bold text-fail"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />
        </svg>
        {t("sair.conta")}
      </button>
      {asking ? (
        <Pergunta
          titulo={t("sair.pergunta")}
          texto={t("sair.aviso")}
          acao={t("sair.acao")}
          ocupado={busy}
          ocupadoLabel={t("sair.saindo")}
          onConfirm={() => void leave()}
          onClose={() => setAsking(false)}
        />
      ) : null}
      </>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-label={t("sair.confirmar")}
      className="grid w-full gap-2 rounded-2xl border border-line bg-surface p-3"
    >
      <p className="text-sm font-semibold text-muted">
        {t("sair.completo")}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          // Foco no Cancelar: o toque acidental no Sair da conta não sai sozinho
          autoFocus
          onClick={() => setAsking(false)}
          className="min-h-11 flex-1 rounded-full border border-line bg-surface font-bold"
        >
          {t("sair.cancelar")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void leave()}
          className="min-h-11 flex-1 rounded-full bg-fail font-bold text-white disabled:opacity-60"
        >
          {t(busy ? "sair.saindo" : "sair.acao")}
        </button>
      </div>
    </div>
  );
}
