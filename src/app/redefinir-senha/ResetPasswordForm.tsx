"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { Mascot, type MascotMood } from "@/components/brand/Mascot";
import { BotaoLink } from "@/components/ui/Botao";
import { Wordmark } from "@/components/brand/Wordmark";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { resetPasswordAndSignIn } from "@/features/auth/actions";
import { useErrorText } from "@/i18n/useErrorText";
import { LOGIN_INPUT, PasswordInput } from "../login/PasswordInput";

const FIELD_TEXT: Record<string, "precisa" | "diferentes"> = { password: "precisa", confirm: "diferentes" };

/** Nova senha pelo link do e-mail: duas vezes a senha, e ao salvar já entra no app. */
export function ResetPasswordForm({ token }: { token: string | null }) {
  const t = useTranslations("login.novaSenha");
  const errorText = useErrorText();
  const tl = useTranslations("login");
  const router = useRouter();
  const [state, action, pending] = useActionState(resetPasswordAndSignIn, null);
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);
  // Salvou: segue em "Entrando…" até a navegação terminar
  const done = !!state?.ok;
  const linkDead = !token || (state && !state.ok && state.code === "RESET_LINK_INVALID");

  useEffect(() => {
    if (!state?.ok) return;
    if (state.data.twoFactor) {
      notify.success(t("salvaCodigo"));
      router.replace("/login");
      return;
    }
    notify.success(t("salva"));
    router.replace("/agenda");
    router.refresh();
  }, [state, router, t]);

  const error = state && !state.ok ? ((state.field && FIELD_TEXT[state.field] ? t(FIELD_TEXT[state.field]!) : null) ?? errorText(state.code)) : null;
  let mood: MascotMood = "neutral";
  if (pending) mood = "thinking";
  else if (done) mood = "happy";
  else if (linkDead || error) mood = "worried";
  else if (focus) mood = show ? "peek" : "shy";

  return (
    <div className="grid gap-5">
      <div className="grid justify-items-center gap-0.5 text-center">
        <span className={done ? "react-pulo" : "mascot-float"}>
          <Mascot kind="bolha" mood={mood} size={104} />
        </span>
        <h1 className="mt-1 text-[2.25rem]" aria-label="bubbly">
          <Wordmark />
        </h1>
        <h2 className="mt-1.5 text-xl font-bold">{linkDead ? t("expirado") : t("crie")}</h2>
        <p className="text-sm font-semibold text-muted">
          {linkDead ? t("expiradoTexto") : t("useForte")}
        </p>
      </div>

      {linkDead ? (
        <div className="login-view grid gap-3">
          <BotaoLink
            href="/login?esqueci=1"
            className="btn-tint flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold"
          >
            {t("pedir")}
          </BotaoLink>
          <Link href="/login" className="flex min-h-11 items-center justify-center text-sm font-bold text-muted">
            {t("voltar")}
          </Link>
        </div>
      ) : (
        <form action={action} noValidate className={`login-view grid gap-3 ${error ? "login-shake" : ""}`}>
          {error ? (
            <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
              {error}
            </p>
          ) : null}
          <input type="hidden" name="token" value={token} />
          {/* Gerenciador de senhas do iPhone associa a senha nova ao app */}
          <input type="text" name="username" autoComplete="username" hidden readOnly />
          <PasswordInput
            id="password"
            label={t("nova")}
            autoComplete="new-password"
            placeholder={t("forte")}
            rules
            onGenerated={() => {
              setShow(true);
              // Preenche também o "Repita a senha" com a senha sugerida
              const pw = (document.getElementById("password") as HTMLInputElement | null)?.value ?? "";
              const confirm = document.getElementById("confirm") as HTMLInputElement | null;
              if (confirm) confirm.value = pw;
              notify.success(tl("senhaCriada"), t("salveTexto"));
            }}
            show={show}
            onToggle={() => setShow((v) => !v)}
            onFocusChange={setFocus}
            invalid={state && !state.ok && state.field === "password"}
          />
          <div className="grid gap-1">
            <label htmlFor="confirm" className="pl-1.5 text-xs font-bold text-muted">
              {t("repita")}
            </label>
            <input
              id="confirm"
              name="confirm"
              type={show ? "text" : "password"}
              required
              autoComplete="new-password"
              placeholder={t("digiteDeNovo")}
              aria-invalid={state && !state.ok && state.field === "confirm" ? true : undefined}
              className={LOGIN_INPUT}
              onFocus={() => setFocus(true)}
              onBlur={() => setFocus(false)}
            />
          </div>
          <SubmitButton pending={pending || done} pendingLabel={done ? t("entrando") : t("salvando")}>
            {t("salvarEntrar")}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
