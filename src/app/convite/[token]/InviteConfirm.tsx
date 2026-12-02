"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { ERROR_MESSAGES, messageFor } from "@/lib/errors";
import { confirmInvite, declineInvite } from "@/features/team/actions";

/** "Agora não" / "Continuar": tira o convite e segue para onde a conta deve ir. */
export function InviteLeave({ label = "Agora não" }: { label?: string }) {
  const [pending, setPending] = useState(false);
  async function leave() {
    setPending(true);
    try {
      const res = await declineInvite();
      window.location.replace(res.ok ? res.data.to : "/agenda");
    } catch {
      setPending(false);
    }
  }
  return (
    <button
      type="button"
      onClick={leave}
      disabled={pending}
      className="min-h-12 rounded-full bg-soft px-5 font-bold text-primary-text"
    >
      {label}
    </button>
  );
}

/** Confirmação explícita do convite: só aqui a conta entra no salão. */
export function InviteConfirm({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const res = await confirmInvite(token);
      if (!res.ok) throw new Error(messageFor(res.code));
      window.location.replace("/agenda");
    } catch (e) {
      setError(e instanceof Error ? e.message : ERROR_MESSAGES.NETWORK);
      setPending(false);
    }
  }

  return (
    <div className="grid gap-3">
      {error ? (
        <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
          {error}
        </p>
      ) : null}
      <SubmitButton type="button" onClick={confirm} pending={pending} pendingLabel="Entrando…">
        Entrar na equipe
      </SubmitButton>
      <InviteLeave />
    </div>
  );
}
