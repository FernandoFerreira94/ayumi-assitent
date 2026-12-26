"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { ERROR_MESSAGES, messageFor, type ErrorCode } from "@/lib/errors";
import { confirmTwoFactorSetup, startTwoFactorSetup } from "../two-factor-actions";
import { adminInput } from "./styles";

type Setup = { qr: string; secret: string; backupCodes: string[] };

/** Ativação em 3 passos: ler o QR, guardar os códigos de recuperação, confirmar com o primeiro código. */
export function TwoFactorSetup() {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);

  async function run<T>(work: () => Promise<T>): Promise<T | null> {
    setPending(true);
    setError(null);
    try {
      return await work();
    } catch {
      setError({ text: ERROR_MESSAGES.NETWORK });
      return null;
    } finally {
      setPending(false);
    }
  }

  const problem = (code: ErrorCode, field?: string) => setError({ text: messageFor(code), field });

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    const r = await run(() => startTwoFactorSetup({ password }));
    if (!r) return;
    if (!r.ok) return problem(r.code, r.field);
    setSetup(r.data);
  }

  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "");
    const r = await run(() => confirmTwoFactorSetup({ code }));
    if (!r) return;
    if (!r.ok) return problem(r.code, r.field);
    notify.success("Autenticador ativado", "Agora conecte o Mercado Pago.");
    router.refresh();
  }

  async function copy(codes: string[]) {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      notify.success("Códigos copiados", "Guarde num lugar seguro, como o gerenciador de senhas.");
    } catch {
      notify.problem(ERROR_MESSAGES.CLIPBOARD);
    }
  }

  const errorText = error ? (
    <p id="setup-error" role="alert" className="text-sm font-bold text-fail">
      {error.text}
    </p>
  ) : null;

  if (!setup) {
    return (
      <form onSubmit={start} noValidate className="grid gap-3">
        <p className="text-sm font-semibold text-muted">
          Antes de conectar, ative o app autenticador (Google Authenticator, 1Password ou Senhas do iPhone). Ele é
          pedido só para mexer na conta que recebe o dinheiro.
        </p>
        <label className="grid gap-1 text-sm font-bold">
          Senha da conta (só se você criou uma)
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={error?.field === "password" ? true : undefined}
            aria-describedby={error ? "setup-error" : undefined}
            className={adminInput}
          />
        </label>
        {errorText}
        <SubmitButton pending={pending} pendingLabel="Preparando…">
          Ativar autenticador
        </SubmitButton>
      </form>
    );
  }

  if (!saved) {
    return (
      <div className="grid gap-3">
        <p className="font-bold">1. Leia o QR no app autenticador</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL gerado no servidor */}
        <img src={setup.qr} alt="QR code para o app autenticador" width={240} height={240} className="mx-auto rounded-2xl bg-white p-2" />
        <p className="text-center text-sm font-semibold text-muted">
          Está no celular? Digite a chave no app: <span className="break-all font-mono">{setup.secret}</span>
        </p>
        <p className="font-bold">2. Guarde os códigos de recuperação</p>
        <p className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait">
          Eles aparecem só agora e servem para entrar com e-mail e senha se você perder o celular.
        </p>
        <ul className="grid grid-cols-2 gap-2 font-mono text-base font-semibold" aria-label="Códigos de recuperação">
          {setup.backupCodes.map((c) => (
            <li key={c} className="rounded-xl bg-soft px-3 py-2 text-center">
              {c}
            </li>
          ))}
        </ul>
        <Botao type="button" onClick={() => copy(setup.backupCodes)} className="btn-glass min-h-12 rounded-2xl px-4 font-bold">
          Copiar códigos
        </Botao>
        <Botao type="button" onClick={() => setSaved(true)} className="btn-tint min-h-13 rounded-2xl px-4 font-bold">
          Já guardei, continuar
        </Botao>
      </div>
    );
  }

  return (
    <form onSubmit={confirm} noValidate className="grid gap-3">
      <label className="grid gap-1 text-sm font-bold">
        3. Código de 6 números que aparece no app
        <input
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={7}
          placeholder="000000"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "setup-error" : undefined}
          className={`${adminInput} text-center tracking-[0.3em]`}
        />
      </label>
      {errorText}
      <SubmitButton pending={pending} pendingLabel="Ativando…">
        Confirmar
      </SubmitButton>
      <Botao type="button" onClick={() => setSaved(false)} className="min-h-11 text-sm font-bold text-primary-text">
        Voltar para o QR
      </Botao>
    </form>
  );
}
