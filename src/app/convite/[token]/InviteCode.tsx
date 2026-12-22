"use client";

import { useEffect, useState } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { ERROR_MESSAGES, messageFor } from "@/lib/errors";
import { confirmInvite, requestInviteCode } from "@/features/team/actions";
import { EmailMismatch, InviteLeave } from "./InviteConfirm";

const RESEND_SECONDS = 59; // mostra 0:59 ao enviar; com o toque de reenviar já passou ~1 s

type Props = {
  token: string;
  /** Contatos já mascarados pelo servidor: o telefone/e-mail inteiro nunca vai ao cliente. */
  contacts: string[];
  /** Só para a tela de "e-mail diferente" quando o convite é para outro e-mail. */
  expected?: string | null;
  current?: string;
};

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "Confirma que é você": a Bubbly manda o código só depois do toque; entra na equipe com os 6 dígitos. */
export function InviteCode({ token, contacts, expected, current }: Props) {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  function fail(errCode: string) {
    if (errCode === "INVITE_EMAIL" && expected && current) return setMismatch(true);
    if (errCode === "INVITE_LOCKED") return setLocked(true);
    setError(messageFor(errCode as never));
  }

  async function send() {
    setPending(true);
    setError(null);
    try {
      const res = await requestInviteCode(token);
      if (!res.ok) fail(res.code);
      else {
        setSent(true);
        setCode("");
        setWait(RESEND_SECONDS);
      }
    } catch {
      setError(ERROR_MESSAGES.NETWORK);
    }
    setPending(false);
  }

  async function enter() {
    if (!/^\d{6}$/.test(code)) return setError(ERROR_MESSAGES.INVITE_CODE_REQUIRED);
    setPending(true);
    setError(null);
    try {
      const res = await confirmInvite(token, code);
      if (res.ok) return window.location.replace("/agenda");
      fail(res.code);
    } catch {
      setError(ERROR_MESSAGES.NETWORK);
    }
    setPending(false);
  }

  if (mismatch) return <EmailMismatch token={token} expected={expected!} current={current!} />;
  if (locked)
    return (
      <div className="grid gap-3">
        <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-center text-sm font-semibold text-fail">
          {ERROR_MESSAGES.INVITE_LOCKED}
        </p>
        <InviteLeave label="Continuar" />
      </div>
    );

  return (
    <div className="grid gap-3">
      <p className="text-center text-base font-semibold text-muted">
        Para confirmar que é você, a Bubbly manda um código de 6 dígitos para {contacts.join(" e ")}.
      </p>
      {error ? (
        <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
          {error}
        </p>
      ) : null}
      {sent ? (
        <>
          <label className="grid gap-1 text-center text-sm font-bold text-muted">
            Código de 6 dígitos
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="min-h-12 rounded-2xl border border-line bg-surface px-4 text-center text-2xl font-bold tracking-[0.4em] text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
          </label>
          <SubmitButton type="button" onClick={enter} pending={pending} pendingLabel="Entrando…">
            Entrar na equipe
          </SubmitButton>
          <button
            type="button"
            onClick={send}
            disabled={wait > 0 || pending}
            className="min-h-12 rounded-full px-5 font-bold text-primary-text disabled:text-muted"
          >
            {wait > 0 ? `Mandar outro código em ${clock(wait)}` : "Mandar outro código"}
          </button>
        </>
      ) : (
        <SubmitButton type="button" onClick={send} pending={pending} pendingLabel="Enviando…">
          Enviar código
        </SubmitButton>
      )}
      <InviteLeave />
    </div>
  );
}
