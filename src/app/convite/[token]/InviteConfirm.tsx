"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { ERROR_MESSAGES, messageFor } from "@/lib/errors";
import { unlinkDeviceOnSignOut } from "@/features/native/device-link";
import { resetLock } from "@/features/native/lock";
import { setLeaving } from "@/features/native/widget-core";
import { confirmInvite, declineInvite } from "@/features/team/actions";
import { authClient } from "@/lib/auth-client";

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

/** Conta errada: diz qual e-mail usar e deixa trocar. */
export function EmailMismatch({ token, expected, current }: { token: string; expected: string; current: string }) {
  const [pending, setPending] = useState(false);
  async function other() {
    setPending(true);
    await unlinkDeviceOnSignOut();
    try {
      const res = await authClient.signOut();
      if (!res.error) await resetLock();
    } catch {
      setLeaving(false);
      setPending(false);
      notify.error("NETWORK");
      return;
    }
    window.location.replace(`/convite/${token}`);
  }
  return (
    <div className="grid gap-3 text-center">
      <p className="text-2xl font-bold">E-mail diferente</p>
      <p role="alert" className="text-base font-semibold text-muted">
        Você entrou com <b className="break-all text-fg">{current}</b>, mas o convite é para{" "}
        <b className="break-all text-fg">{expected}</b>.
      </p>
      <SubmitButton type="button" onClick={other} pending={pending} pendingLabel="Saindo…">
        Entrar com outra conta
      </SubmitButton>
      <p className="text-sm font-semibold text-muted">Pedir novo convite ao estabelecimento</p>
    </div>
  );
}

/** Confirmação explícita do convite: só aqui a conta entra no salão. */
export function InviteConfirm({ token, expected, current }: { token: string; expected?: string | null; current?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState(false);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const res = await confirmInvite(token);
      if (!res.ok && res.code === "INVITE_EMAIL" && expected && current) return setMismatch(true);
      if (!res.ok) throw new Error(messageFor(res.code));
      window.location.replace("/agenda");
    } catch (e) {
      setError(e instanceof Error ? e.message : ERROR_MESSAGES.NETWORK);
      setPending(false);
    }
  }

  if (mismatch) return <EmailMismatch token={token} expected={expected!} current={current!} />;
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
