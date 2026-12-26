"use client";

import { useActionState, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { PasswordRulesList, SuggestPasswordButton } from "@/app/login/PasswordInput";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { currentPushEndpoint } from "@/features/push/device";
import { authClient } from "@/lib/auth-client";
import { PASSWORD_MAX, generatePassword, missingPasswordRules, passwordPairState } from "@/lib/password";

const input = "min-h-13 w-full rounded-2xl border px-4 text-base font-semibold transition-colors";

/**
 * Trocar a senha sem sair da conta. A rota do Better Auth confere a atual, derruba os outros aparelhos e
 * limita as tentativas (`lib/auth.ts`). O campo oculto de e-mail faz o iPhone atualizar a senha no Chaves.
 */
export function ChangePasswordSheet({
  open,
  onOpenChange,
  email,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string;
}) {
  const side = useSheetSide();
  const [show, setShow] = useState(false);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [wrongCurrent, setWrongCurrent] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const pair = passwordPairState(password, confirm);
  const same = !!password && password === current;
  const blocked = !current || same || pair !== "ok" || missingPasswordRules(password).length > 0;

  const changeOpen = (next: boolean) => {
    if (!next) {
      setCurrent("");
      setPassword("");
      setConfirm("");
      setShow(false);
      setWrongCurrent(false);
    }
    onOpenChange(next);
  };

  const [, action] = useActionState(async () => {
    // O servidor apaga os avisos dos outros aparelhos; sem saber qual é este, apagaria o dele também
    const keep = await currentPushEndpoint().catch(() => null);
    const res = await authClient
      .changePassword({
        currentPassword: current,
        newPassword: password,
        revokeOtherSessions: true,
        ...(keep && { fetchOptions: { headers: { "x-push-endpoint": keep } } }),
      })
      .catch(() => null);
    if (!res) notify.error("NETWORK");
    else if (!res.error) {
      notify.success("Senha trocada", "Os outros aparelhos saíram da conta.");
      changeOpen(false);
    } else if (res.error.code === "INVALID_PASSWORD") setWrongCurrent(true);
    else notify.error(res.error.status === 429 ? "LINK_RATE_LIMITED" : "UNKNOWN");
    return null;
  }, null);

  async function sendResetLink() {
    setSendingLink(true);
    const res = await authClient.requestPasswordReset({ email, redirectTo: "/redefinir-senha" }).catch(() => null);
    setSendingLink(false);
    if (!res) notify.error("NETWORK");
    else if (res.error) notify.error(res.error.status === 429 ? "LINK_RATE_LIMITED" : "UNKNOWN");
    else notify.success("Enviamos um link para o seu e-mail");
  }

  const type = show ? "text" : "password";
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={changeOpen}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] overflow-y-auto rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
            "sheet z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Title className="pb-1 text-xl font-bold">Trocar senha</Drawer.Title>
          <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
            Este aparelho continua na conta. Os outros saem.
          </Drawer.Description>
          <form action={action} className="grid gap-3">
            <input
              type="email"
              name="username"
              autoComplete="username"
              value={email}
              readOnly
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
            <label className="grid gap-1 text-sm font-bold">
              Senha atual
              <input
                type={type}
                required
                maxLength={PASSWORD_MAX}
                value={current}
                onChange={(e) => {
                  setCurrent(e.target.value);
                  setWrongCurrent(false);
                }}
                autoComplete="current-password"
                className={`${input} ${wrongCurrent ? "border-fail" : ""}`}
                aria-invalid={wrongCurrent}
              />
            </label>
            {wrongCurrent ? (
              <p role="alert" className="text-sm font-bold text-fail">
                A senha atual não confere.
              </p>
            ) : null}
            <button
              type="button"
              onClick={sendResetLink}
              disabled={sendingLink}
              className="min-h-11 justify-self-start rounded-xl px-1.5 text-sm font-bold text-primary-text disabled:opacity-60"
            >
              Esqueci minha senha
            </button>
            <label className="grid gap-1 text-sm font-bold">
              Nova senha
              <span className="relative">
                <input
                  type={type}
                  required
                  maxLength={PASSWORD_MAX}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  aria-describedby="change-password-rules"
                  className={`${input} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute inset-y-0 right-1 grid w-12 place-items-center text-muted"
                  aria-label={show ? "Esconder senha" : "Mostrar senha"}
                  aria-pressed={show}
                >
                  <Icon name={show ? "eyeOff" : "eye"} />
                </button>
              </span>
            </label>
            <div className="grid gap-1 pl-1">
              <PasswordRulesList id="change-password-rules" value={password} />
              <SuggestPasswordButton
                onSuggest={() => {
                  const pw = generatePassword();
                  setPassword(pw);
                  setConfirm(pw);
                  setShow(true);
                  notify.success("Senha forte criada", "Ao trocar, aceite guardar a senha no navegador ou no celular.");
                }}
              />
            </div>
            <label className="grid gap-1 text-sm font-bold">
              Repita a senha
              <input
                type={type}
                required
                maxLength={PASSWORD_MAX}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                className={`${input} ${pair === "mismatch" ? "border-fail" : pair === "idle" ? "" : "border-ok"}`}
                aria-invalid={pair === "mismatch"}
              />
            </label>
            <p aria-live="polite" className="min-h-5 text-sm font-bold text-fail">
              {same
                ? "A senha nova precisa ser diferente da atual."
                : pair === "mismatch"
                  ? "As senhas não são iguais."
                  : null}
            </p>
            <SubmitButton pendingLabel="Trocando…" disabled={blocked}>
              Trocar senha
            </SubmitButton>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
