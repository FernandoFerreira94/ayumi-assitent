"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { lazy, useEffect, useRef, useState } from "react";
import { Mascot, type MascotMood } from "@/components/brand/Mascot";
import { Wordmark } from "@/components/brand/Wordmark";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { Cena } from "@/components/entrada/Cena";
import { BotaoPalco, SetaVoltar, VoltarPalco } from "@/components/entrada/BotaoPalco";
import { Palco } from "@/components/entrada/Palco";
import type { Pose } from "@/components/entrada/poses";
import { notify } from "@/components/feedback/toast";
import { readRememberedEmail, saveRememberedEmail } from "@/features/auth/remember-email";
import { offerToSavePassword } from "@/features/auth/save-password";
import { loginHref, parseSiteChoice, siteChoiceQuery } from "@/features/billing/site-choice";
import { InstallGuide } from "@/features/install/InstallGuide";
import { isNativeShell } from "@/features/install/platform";
import { useNativeShell } from "@/features/install/useNativeShell";
import type { LoginProvider } from "@/features/native/handoff-core";
import { authClient } from "@/lib/auth-client";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { useErrorText } from "@/i18n/useErrorText";
import PT from "../../../messages/pt-BR/login.json";
import { useTranslations } from "next-intl";
import { PRIVACY_URL, SITE_URL, TERMS_URL } from "@/lib/legal";
import { PASSWORD_MAX, PASSWORD_MIN, missingPasswordRules } from "@/lib/password";
import { Icon, type IconName } from "@/components/ui/Icon";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { useGlass } from "@/features/glass/useGlass";
import { LoginPanelBubbles } from "./LoginPanelBubbles";
import { GoogleG, SocialButtons } from "./SocialButtons";
import { LOGIN_INPUT as input, PasswordInput } from "./PasswordInput";
import { Reserva } from "@/components/ui/Reserva";

const LembrarVidro = lazy(() => import("./LembrarVidro").then((m) => ({ default: m.LembrarVidro })));

/** E-mail fora da lista de acesso (piloto): explica o que fazer, em vez de só "sem acesso". */
export const LOGIN_NOT_ALLOWED = PT.erro.naoLiberado;

type ErroLogin = keyof typeof PT.erro;

/** Texto para o código de erro do login. Sem tradutores, em português. */
export function authErrorText(
  code: string | null | undefined,
  t: (key: ErroLogin) => string = (key) => PT.erro[key],
  erro: (code: ErrorCode) => string = messageFor,
): string | null {
  if (!code) return null;
  const c = code.toUpperCase();
  if (c === "USER_CANCELLED_AUTHORIZE") return t("appleCancelado");
  if (c.includes("INVITE_EXPIRED")) return erro("INVITE_EXPIRED");
  if (c.includes("INVITE_USED")) return erro("INVITE_USED");
  if (c.includes("INVITE_INVALID")) return erro("INVITE_INVALID");
  if (c.includes("NOT_ALLOWED") || c === "UNABLE_TO_CREATE_USER") return t("naoLiberado");
  if (c.includes("INVALID_EMAIL_OR_PASSWORD") || c.includes("INVALID_PASSWORD")) return t("senhaErrada");
  if (c.includes("USER_ALREADY_EXISTS")) return t("jaExiste");
  if (c.includes("PASSWORD_TOO_SHORT")) return t("senhaCurta");
  if (c.includes("WEAK_PASSWORD")) return t("senhaFraca");
  if (c.includes("INVALID_EMAIL")) return t("emailInvalido");
  if (c.includes("INVALID_CODE") || c.includes("INVALID_BACKUP_CODE")) return t("codigoInvalido");
  if (c.includes("TOO_MANY") || c.includes("LOCKED")) return t("muitasTentativas");
  if (c.includes("TWO_FACTOR_COOKIE")) return t("codigoExpirou");
  if (c.includes("EMAIL_NOT_VERIFIED")) return t("confirmeEmail");
  if (c.includes("TOKEN_EXPIRED") || c === "INVALID_TOKEN" || c === "USER_NOT_FOUND") return t("linkVencido");
  return t("generico");
}

// Conta nova pelo Google ou pela Apple (e-mail já verificado por eles) ou por e-mail e senha ("signup"), que só abre depois de
// confirmar o e-mail pelo link ("check").
// "code": conta com 2FA (só o dono do produto) pede o código do app autenticador depois da senha.
// "forgot"/"sent": esqueci a senha (link por e-mail, que leva para /redefinir-senha).
type View = "start" | "email" | "signup" | "check" | "code" | "forgot" | "sent";
/** Cada tela é uma cena do palco: onde o mascote fica e o que ela diz (o mascote muda de lugar, a página não). */
const CENAS = {
  // Sem título à vista: o mascote e os dois botões falam por si. O leitor de tela ouve o nome da página
  start: { pose: "cena", titulo: "inicio", texto: null },
  email: { pose: "espia", titulo: "email", texto: null },
  signup: { pose: "senta", titulo: "cadastro", texto: null },
  check: { pose: "cena", titulo: "confira", texto: null },
  code: { pose: "espia", titulo: "codigo", texto: "codigoTexto" },
  forgot: { pose: "espia", titulo: "esqueci", texto: "esqueciTexto" },
  sent: { pose: "cena", titulo: "enviado", texto: "enviadoTexto" },
} as const satisfies Record<View, { pose: Pose; titulo: string; texto: string | null }>;

/** Cada toque no Bubbly é a próxima reação desta lista, em ordem; só movimento, sem legenda. */
const REACTIONS = ["pulo", "gelatina", "piscadinha", "coracoes", "bolhinhas", "rodopio"] as const;
const REACT_MS = 1300;
/** Espera para reenviar o e-mail de confirmação. */
const RESEND_WAIT_S = 60;
/**
 * Para onde o link de confirmação volta: com sessão, o /login leva ao /entrar (Painel, ou /assinar se há plano
 * escolhido); com erro, mostra o aviso aqui.
 */
const VERIFY_CALLBACK = "/login?confirmado=1";
/** Quanto tempo a Bolha fica preocupada depois de um erro. */
const WORRY_MS = 2200;

export { GoogleG };

/** Desktop: a Bolha grande do painel pula; no celular ela flutua acima do título. */
const STARS = [
  { d: "M80 60Q84 84 108 88Q84 92 80 116Q76 92 52 88Q76 84 80 60Z", c: "login-star" },
  { d: "M450 120Q453 138 471 141Q453 144 450 162Q447 144 429 141Q447 138 450 120Z", c: "login-star login-star-pink" },
  { d: "M420 330Q423 346 439 349Q423 352 420 368Q417 352 401 349Q417 346 420 330Z", c: "login-star login-star-light" },
];

/** Desktop: o que o sistema faz, em três cartões discretos abaixo da Bolha. */
const FEATURES = [
  { icon: "calendar", key: "agenda" },
  { icon: "chat", key: "lembretes" },
  { icon: "wallet", key: "financeiro" },
] as const;

/** `children`: aviso de lançamento e links legais, só na tela de entrada (nas outras a folha fica curta). */
export function LoginForm({
  children,
  mascot = "bolha",
  inApp = false,
  apple = false,
  invite = null,
}: {
  children?: React.ReactNode;
  /** Topete no aparelho de barbearia; Bolha no resto. */
  mascot?: "bolha" | "topete";
  /** Palpite do servidor: aberto pelo app da loja. */
  inApp?: boolean;
  /** As chaves da Apple existem no servidor. */
  apple?: boolean;
  /** Veio do convite da equipe pelo "Entrar com e-mail": abre em Criar conta, com o e-mail do convite. */
  invite?: { salon: string; email: string | null } | null;
}) {
  const t = useTranslations("login");
  const errorText = useErrorText();
  const authText = (code: string | null | undefined) => authErrorText(code, (key) => t(`erro.${key}`), errorText);
  const native = useNativeShell(inApp);
  const glass = useGlass();
  const router = useRouter();
  const params = useSearchParams();
  // Sempre começa na tela de entrada, mesmo com o ?criar=1 de links antigos do site (decisão de 23/12/2026)
  const [view, setView] = useState<View>(params.get("esqueci") ? "forgot" : invite ? "signup" : "start");
  // O plano escolhido vai no link de confirmação: aberto em outro navegador (sem o cookie), o proxy o grava de novo
  const choice = parseSiteChoice(params);
  const verifyCallback = choice ? `${VERIFY_CALLBACK}&${siteChoiceQuery(choice)}` : VERIFY_CALLBACK;
  // E-mail digitado numa tela já vem preenchido na outra (entrar ↔ esqueci a senha)
  const [email, setEmail] = useState(invite?.email ?? "");
  // "Lembrar meu e-mail": o e-mail salvo neste aparelho já vem preenchido (e a caixa marcada)
  const [remember, setRemember] = useState(true);
  const [rememberedEmail, setRememberedEmail] = useState("");
  const [pendingSocial, setPendingSocial] = useState<LoginProvider | null>(null);
  const [pendingEmail, setPendingEmail] = useState(false);
  const [error, setError] = useState<string | null>(authText(params.get("error")));
  // Chegou com erro do login social: a Bolha já abre preocupada.
  const [worriedAt, setWorriedAt] = useState(() => (params.get("error") ? 1 : 0));
  const [success, setSuccess] = useState(false);
  // O que a Bolha acompanha: o campo em foco, o tamanho do texto digitado e se a senha está à mostra
  const [focus, setFocus] = useState<"text" | "password" | null>(null);
  const [typed, setTyped] = useState(0);
  const [showPass, setShowPass] = useState(false);
  const [wait, setWait] = useState(0);
  const [reaction, setReaction] = useState<{ n: number; k: (typeof REACTIONS)[number] } | null>(null);
  const taps = useRef(0);
  // Login com 2FA: guarda e-mail e senha até o código passar, para oferecer salvar no gerenciador de senhas
  const pendingCredential = useRef<{ email: string; password: string } | null>(null);

  // Voltou do Google ou da Apple com erro (?error=...): toast com a Bolha preocupada e limpa o endereço.
  useEffect(() => {
    const text = authText(params.get("error"));
    if (!text) return;
    notify.problem(text);
    // Sai o erro, fica o plano escolhido: quem entrar ou reenviar a partir daqui ainda o leva
    router.replace(choice ? loginHref(choice) : "/login");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na chegada à tela
  }, []);

  useEffect(() => {
    if (!reaction) return;
    const id = setTimeout(() => setReaction(null), REACT_MS);
    return () => clearTimeout(id);
  }, [reaction]);
  // Contagem para liberar o "Reenviar e-mail"
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  useEffect(() => {
    if (!worriedAt) return;
    const id = setTimeout(() => setWorriedAt(0), WORRY_MS);
    return () => clearTimeout(id);
  }, [worriedAt]);

  const busy = pendingSocial !== null || pendingEmail;

  /** "Continuar com e-mail": traz o e-mail lembrado neste aparelho (lido no toque, não no carregamento, para não divergir do servidor). */
  function openEmail() {
    const saved = readRememberedEmail();
    setRememberedEmail(saved);
    if (saved) setEmail((current) => current || saved);
    go("email");
  }

  function go(next: View) {
    setView(next);
    setError(null);
    setFocus(null);
    setShowPass(false);
  }

  function fail(text: string | null) {
    setError(text);
    setWorriedAt((n) => n + 1);
  }

  function tapMascot() {
    if (busy) return;
    const k = REACTIONS[taps.current++ % REACTIONS.length];
    setReaction({ n: taps.current, k });
  }

  async function social(provider: LoginProvider) {
    setPendingSocial(provider);
    setError(null);
    // App da loja: o Google não deixa entrar na WebView; abre o navegador do sistema e volta pelo link do app
    if (isNativeShell(navigator.userAgent)) {
      try {
        const { startNativeGoogleLogin } = await import("@/features/native/google-login");
        await startNativeGoogleLogin(() => setPendingSocial(null), provider);
      } catch {
        fail(errorText("NETWORK"));
        setPendingSocial(null);
      }
      return;
    }
    const res = await authClient.signIn.social({
      provider,
      callbackURL: "/entrar",
      errorCallbackURL: "/login",
    });
    if (res?.error) {
      fail(authText(res.error.message) ?? errorText("NETWORK"));
      setPendingSocial(null);
    }
    // Sem erro: o navegador segue para o provedor; o botão continua em carregamento.
  }

  async function submitEmail(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") ?? "").trim();
    setEmail(email);
    const remember = fd.get("remember") === "on";
    const password = String(fd.get("password") ?? "");
    if (!/^\S+@\S+\.\S+$/.test(email)) return fail(t("erro.emailExemplo"));
    if (!password) return fail(t("erro.digiteSenha"));
    (document.activeElement as HTMLElement | null)?.blur();
    // Senha à mostra vira campo de texto: o gerenciador de senhas não a reconhece para salvar
    setShowPass(false);
    setPendingEmail(true);
    setError(null);
    try {
      const res = await authClient.signIn.email({ email, password, callbackURL: verifyCallback });
      if (res.error) {
        // Senha certa, e-mail ainda não confirmado: o servidor já mandou outro link
        if ((res.error.code ?? "").toUpperCase().includes("EMAIL_NOT_VERIFIED")) {
          go("check");
          setWait(RESEND_WAIT_S);
          notify.info(t("linkNovo"), t("linkNovoTexto"));
          return;
        }
        return fail(authText(res.error.code ?? res.error.message));
      }
      if (res.data && "twoFactorRedirect" in res.data && res.data.twoFactorRedirect) {
        pendingCredential.current = { email, password };
        saveRememberedEmail(email, remember);
        return go("code");
      }
      saveRememberedEmail(email, remember);
      setSuccess(true);
      notify.success(t("entrando"));
      // Login validado: PC e Android oferecem "Salvar senha?" (Safari/iPhone salvam pela navegação abaixo)
      await offerToSavePassword(email, password);
      // Navegação completa: o /entrar lê a sessão nova e leva ao Painel (ou ao /admin, se for o dono)
      window.location.replace("/entrar");
    } catch {
      fail(errorText("NETWORK"));
    } finally {
      setPendingEmail(false);
    }
  }

  async function submitSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    const typed = String(fd.get("email") ?? "").trim();
    const password = String(fd.get("new-password") ?? "");
    setEmail(typed);
    if (name.length < 2) return fail(t("erro.digiteNome"));
    if (!/^\S+@\S+\.\S+$/.test(typed)) return fail(t("erro.emailExemplo"));
    const missing = missingPasswordRules(password);
    if (missing.length)
      return fail(t("erro.senhaPrecisa", { itens: missing.map((r) => t(`regras.${r.key}`).toLowerCase()).join(", ") }));
    if (password.length > PASSWORD_MAX) return fail(t("erro.senhaLonga", { max: PASSWORD_MAX }));
    (document.activeElement as HTMLElement | null)?.blur();
    // Senha à mostra vira campo de texto: o gerenciador de senhas não a reconhece para salvar
    setShowPass(false);
    setPendingEmail(true);
    setError(null);
    try {
      // Resposta igual para e-mail novo e e-mail que já tem conta (a dona recebe aviso por e-mail)
      const res = await authClient.signUp.email({ name, email: typed, password, callbackURL: verifyCallback });
      if (res.error) {
        if (res.error.status === 429) return fail(t("erro.muitosPedidos"));
        return fail(authText(res.error.code ?? res.error.message));
      }
      // Conta criada: oferece salvar a senha (essencial quando ela foi sugerida pelo botão)
      await offerToSavePassword(typed, password);
      go("check");
      setWait(RESEND_WAIT_S);
    } catch {
      fail(errorText("NETWORK"));
    } finally {
      setPendingEmail(false);
    }
  }

  async function resend() {
    if (wait > 0 || busy) return;
    setPendingEmail(true);
    setError(null);
    try {
      const res = await authClient.sendVerificationEmail({ email, callbackURL: verifyCallback });
      if (res.error) {
        return fail(
          res.error.status === 429
            ? t("erro.muitosPedidos")
            : errorText("UNKNOWN"),
        );
      }
      setWait(RESEND_WAIT_S);
      notify.success(t("reenviado"));
    } catch {
      fail(errorText("NETWORK"));
    } finally {
      setPendingEmail(false);
    }
  }

  async function submitForgot(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    if (!/^\S+@\S+\.\S+$/.test(typed)) return fail(t("erro.emailExemplo"));
    (document.activeElement as HTMLElement | null)?.blur();
    setEmail(typed);
    setPendingEmail(true);
    setError(null);
    try {
      // Resposta igual exista ou não a conta: a tela nunca diz se o e-mail está cadastrado
      const res = await authClient.requestPasswordReset({ email: typed, redirectTo: "/redefinir-senha" });
      if (res.error) {
        const c = (res.error.code ?? "").toUpperCase();
        return fail(
          res.error.status === 429 || c.includes("TOO_MANY")
            ? t("erro.muitosPedidos")
            : errorText("UNKNOWN"),
        );
      }
      go("sent");
    } catch {
      fail(errorText("NETWORK"));
    } finally {
      setPendingEmail(false);
    }
  }

  async function submitCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s+/g, "");
    if (!code) return fail(t("erro.digiteCodigo"));
    (document.activeElement as HTMLElement | null)?.blur();
    setPendingEmail(true);
    setError(null);
    try {
      // 6 números = app autenticador; o resto é código de recuperação
      const res = /^\d{6}$/.test(code)
        ? await authClient.twoFactor.verifyTotp({ code })
        : await authClient.twoFactor.verifyBackupCode({ code });
      if (res.error) return fail(authText(res.error.code ?? res.error.message));
      setSuccess(true);
      notify.success(t("entrando"));
      const cred = pendingCredential.current;
      pendingCredential.current = null;
      if (cred) await offerToSavePassword(cred.email, cred.password);
      // Navegação completa: o /entrar lê a sessão nova e leva ao Painel (ou ao /admin, se for o dono)
      window.location.replace("/entrar");
    } catch {
      fail(errorText("NETWORK"));
    } finally {
      setPendingEmail(false);
    }
  }

  const worried = worriedAt > 0;
  let mood: MascotMood = "neutral";
  if (busy) mood = "thinking";
  else if (success) mood = "happy";
  else if (worried) mood = "worried";
  else if (focus === "password") mood = showPass ? "peek" : "shy";
  else if (reaction) mood = reaction.k === "piscadinha" ? "wink" : "happy";
  const look: [number, number] = focus === "text" ? [-12 + Math.min(typed, 28) * 0.9, 12] : [0, 0];
  const motion = success ? "react-pulo" : worried ? "login-worry" : reaction ? `react-${reaction.k}` : "mascot-float";

  const textField = {
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
      setFocus("text");
      setTyped(e.currentTarget.value.length);
    },
    onInput: (e: React.FormEvent<HTMLInputElement>) => {
      setTyped(e.currentTarget.value.length);
      // O e-mail digitado vai junto para a outra tela (entrar, criar conta, esqueci a senha)
      if (e.currentTarget.name === "email") setEmail(e.currentTarget.value);
    },
    onBlur: () => setFocus(null),
  };

  const mascotKey = reaction?.n ?? (success ? "ok" : worried ? worriedAt : "idle");
  const sparkles =
    reaction?.k === "coracoes" || reaction?.k === "bolhinhas" ? (
      <span key={reaction.n} className="pointer-events-none absolute inset-0" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <i
            key={i}
            className={reaction.k === "coracoes" ? "login-heart" : "login-bubble"}
            style={{ left: `${i % 2 ? 72 + (i % 3) * 6 : 12 + (i % 3) * 6}%`, animationDelay: `${i * 70}ms` }}
          />
        ))}
      </span>
    ) : null;

  const lembrar = (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 pl-1.5 text-sm font-bold text-muted">
      <input
        type="checkbox"
        name="remember"
        checked={remember}
        onChange={(e) => setRemember(e.target.checked)}
        className="size-5 accent-[var(--primary)]"
      />
      {t("lembrar")}
    </label>
  );

  const linkClass = "min-h-11 px-3 text-center text-sm font-bold text-primary-text";
  const alerta = error ? (
    <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
      {error}
    </p>
  ) : null;
  const shake = worried ? "login-shake" : "";

  const invited = invite && (view === "signup" || view === "email");
  const cena = CENAS[view];
  const titulo = invited ? t("cena.equipe", { salao: invite.salon }) : t(`cena.${cena.titulo}`);
  const texto: React.ReactNode =
    view === "check"
      ? t.rich("cena.mandamosLink", { email: () => <strong className="break-all">{email}</strong> })
      : cena.texto
        ? t(`cena.${cena.texto}`)
        : undefined;

  const topo =
    view === "start" ? (
      <>
        {native ? null : (
          <BotaoPalco como="a" href={SITE_URL}>
            <SetaVoltar />
            {t("voltarSite")}
          </BotaoPalco>
        )}
        <span role="img" aria-label="bubbly" className="ml-auto pr-1 text-[1.6rem] lg:hidden">
          <Wordmark className="!text-white" />
        </span>
      </>
    ) : view === "email" || view === "signup" || view === "code" ? (
      <VoltarPalco onClick={() => go("start")} />
    ) : view === "forgot" ? (
      <VoltarPalco onClick={() => go("email")} />
    ) : null;

  let corpo: { children?: React.ReactNode; acoes: React.ReactNode };
  if (view === "start") {
    corpo = {
      acoes: (
        <>
          {alerta}
          <SocialButtons apple={apple} busy={busy} pending={pendingSocial} onSocial={(p) => void social(p)} />
          {/* Só texto, para a Apple e o Google serem os únicos botões; a área de toque continua com 44 px */}
          <div className="flex flex-wrap justify-center gap-x-3">
            <button type="button" onClick={() => go("signup")} disabled={busy} className={linkClass}>
              {t("criarConta")}
            </button>
            <button type="button" onClick={openEmail} disabled={busy} className={linkClass}>
              {t("continuarEmail")}
            </button>
            <button type="button" onClick={() => go("forgot")} disabled={busy} className={linkClass}>
              {t("esqueceuSenha")}
            </button>
          </div>
          <InstallGuide compact />
          {children}
        </>
      ),
    };
  } else if (view === "code") {
    corpo = {
      children: (
        <>
          {alerta}
          <form id="form-code" onSubmit={submitCode} noValidate className={`grid gap-3 ${shake}`}>
            <div className="grid gap-1">
              <label htmlFor="code" className="pl-1.5 text-xs font-bold text-muted">
                {t("codigo")}
              </label>
              <CampoVidro>
                <input
                  id="code"
                  name="code"
                  required
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={11}
                  placeholder="000000"
                  autoFocus
                  className={`${input} text-center tracking-[0.3em]`}
                  {...textField}
                />
              </CampoVidro>
            </div>
          </form>
          <p className="text-center text-sm font-semibold text-muted">{t("semCelular")}</p>
        </>
      ),
      acoes: (
        <SubmitButton form="form-code" pending={pendingEmail} disabled={busy} pendingLabel={t("conferindo")}>
          {t("confirmar")}
        </SubmitButton>
      ),
    };
  } else if (view === "forgot") {
    corpo = {
      children: (
        <>
          {alerta}
          <form id="form-forgot" onSubmit={submitForgot} noValidate className={`grid gap-3 ${shake}`}>
            <div className="grid gap-1">
              <label htmlFor="forgot-email" className="pl-1.5 text-xs font-bold text-muted">
                {t("emailDaConta")}
              </label>
              <CampoVidro>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  inputMode="email"
                  placeholder={t("emailPlaceholder")}
                  defaultValue={email}
                  autoFocus
                  className={input}
                  {...textField}
                />
              </CampoVidro>
            </div>
          </form>
          <p className="text-center text-sm font-semibold text-muted">
            {t("entraGoogle")}
          </p>
        </>
      ),
      acoes: (
        <SubmitButton form="form-forgot" pending={pendingEmail} disabled={busy} pendingLabel={t("enviando")}>
          {t("enviarLink")}
        </SubmitButton>
      ),
    };
  } else if (view === "signup") {
    corpo = {
      children: (
        <>
          {alerta}
          <form id="form-signup" onSubmit={submitSignup} noValidate className={`grid gap-3 ${shake}`}>
            <div className="grid gap-1">
              <label htmlFor="name" className="pl-1.5 text-xs font-bold text-muted">
                {t("seuNome")}
              </label>
              <CampoVidro>
                <input
                  id="name"
                  name="name"
                  required
                  autoComplete="name"
                  autoCapitalize="words"
                  maxLength={80}
                  placeholder={t("seuNome")}
                  autoFocus
                  className={input}
                  {...textField}
                />
              </CampoVidro>
            </div>
            <div className="grid gap-1">
              <label htmlFor="signup-email" className="pl-1.5 text-xs font-bold text-muted">
                {t("email")}
              </label>
              <CampoVidro>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  inputMode="email"
                  placeholder={t("emailPlaceholder")}
                  defaultValue={email}
                  className={input}
                  {...textField}
                />
              </CampoVidro>
            </div>
            <PasswordInput
              id="new-password"
              label={t("crieSenha")}
              autoComplete="new-password"
              placeholder={t("senhaPlaceholder", { min: PASSWORD_MIN })}
              rules
              onGenerated={() => {
                setShowPass(true);
                notify.success(t("senhaCriada"), t("senhaCriadaTexto"));
              }}
              show={showPass}
              onToggle={() => setShowPass((v) => !v)}
              onFocusChange={(f) => setFocus(f ? "password" : null)}
            />
          </form>
          <p className="text-center text-xs font-semibold text-muted">
            {t.rich("aceiteCadastro", {
              termos: (texto) => (
                <a href={TERMS_URL} className="font-bold text-primary-text">
                  {texto}
                </a>
              ),
              privacidade: (texto) => (
                <a href={PRIVACY_URL} className="font-bold text-primary-text">
                  {texto}
                </a>
              ),
            })}
          </p>
        </>
      ),
      acoes: (
        <>
          <SubmitButton form="form-signup" pending={pendingEmail} disabled={busy} pendingLabel={t("criando")}>
            {t("criarConta")}
          </SubmitButton>
          <p className="text-center text-sm font-semibold text-muted">
            {t("jaTemConta")}{" "}
            <button type="button" onClick={() => go("email")} className="min-h-11 font-bold text-primary-text">
              {t("entrar")}
            </button>
          </p>
        </>
      ),
    };
  } else if (view === "check") {
    corpo = {
      children: (
        <>
          {alerta}
          <p className="rounded-2xl bg-soft px-4 py-3.5 text-sm font-semibold text-primary-text">
            {t("naoChegou")}
          </p>
        </>
      ),
      acoes: (
        <>
          <SubmitButton
            type="button"
            onClick={resend}
            pending={pendingEmail}
            disabled={busy || wait > 0}
            pendingLabel={t("reenviando")}
          >
            {wait > 0 ? t("reenviarEm", { s: wait }) : t("reenviar")}
          </SubmitButton>
          <button type="button" onClick={() => go("email")} className={linkClass}>
            {t("jaConfirmei")}
          </button>
          <button type="button" onClick={() => go("signup")} className={linkClass}>
            {t("outroEmail")}
          </button>
        </>
      ),
    };
  } else if (view === "sent") {
    corpo = {
      children: (
        <>
          <div className="grid gap-1.5 rounded-2xl bg-soft px-4 py-3.5 text-sm font-semibold text-primary-text">
            <p>
              {t.rich("enviadoPara", { email: () => <strong className="break-all">{email}</strong> })}
            </p>
            <p className="font-medium">{t("naoChegou")}</p>
          </div>
        </>
      ),
      acoes: (
        <>
          <SubmitButton type="button" onClick={() => go("email")} pendingLabel={t("voltando")}>
            {t("voltarEntrar")}
          </SubmitButton>
          <button type="button" onClick={() => go("forgot")} className={linkClass}>
            {t("outroEmail")}
          </button>
        </>
      ),
    };
  } else {
    corpo = {
      children: (
        <>
          {alerta}
          <form id="form-email" onSubmit={submitEmail} noValidate className={`grid gap-3 ${shake}`}>
            <div className="grid gap-1">
              <label htmlFor="email" className="pl-1.5 text-xs font-bold text-muted">
                {t("email")}
              </label>
              <CampoVidro>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  inputMode="email"
                  placeholder={t("emailPlaceholder")}
                  defaultValue={email}
                  autoFocus={!rememberedEmail}
                  className={input}
                  {...textField}
                />
              </CampoVidro>
            </div>
            <PasswordInput
              id="password"
              label={t("senha")}
              autoComplete="current-password"
              placeholder={t("suaSenha")}
              show={showPass}
              onToggle={() => setShowPass((v) => !v)}
              onFocusChange={(f) => setFocus(f ? "password" : null)}
              autoFocus={!!rememberedEmail}
            />
            <div className="-mt-1 flex items-center justify-between gap-2">
              {glass ? (
                <Reserva fallback={lembrar}>
                  <LembrarVidro checked={remember} onChange={setRemember} />
                </Reserva>
              ) : (
                lembrar
              )}
              <button
                type="button"
                onClick={() => go("forgot")}
                disabled={busy}
                className="flex min-h-11 items-center whitespace-nowrap pl-1.5 text-sm font-bold text-primary-text"
              >
                {t("esqueciMinha")}
              </button>
            </div>
          </form>
        </>
      ),
      acoes: (
        <>
          <SubmitButton form="form-email" pending={pendingEmail} disabled={busy} pendingLabel={t("entrandoBotao")}>
            {t("entrar")}
          </SubmitButton>
          <p className="text-center text-sm font-semibold text-muted">
            {t("aindaNao")}{" "}
            <button
              type="button"
              onClick={() => go("signup")}
              disabled={busy}
              className="min-h-11 font-bold text-primary-text"
            >
              {t("criarConta")}
            </button>
          </p>
        </>
      ),
    };
  }

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-2 lg:gap-6 lg:p-6">
      {/* Painel só no desktop: a mesma Bolha do formulário, grande, reagindo ao que se digita */}
      <section className="login-panel hidden lg:flex" aria-label="Bubbly">
        <LoginPanelBubbles tone={mascot} />
        <span role="img" aria-label="bubbly" className="relative text-[2.25rem]">
          <Wordmark className="!text-white" />
        </span>
        <div className="relative my-auto grid justify-items-center">
          <svg className="login-stars" viewBox="0 0 520 420" aria-hidden="true">
            {STARS.map((s) => (
              <path key={s.d} d={s.d} className={s.c} />
            ))}
          </svg>
          <button
            type="button"
            onClick={tapMascot}
            aria-label={t("brincar")}
            data-abertura-alvo=""
            className="login-mascot relative grid justify-items-center rounded-3xl"
          >
            <span key={mascotKey} className={motion === "mascot-float" ? "login-hop" : motion}>
              <Mascot kind={mascot} mood={mood} look={look} size={233} />
            </span>
            <span className="login-panel-shadow" aria-hidden="true" />
          </button>
          {sparkles}
        </div>
        {/* Tablet/notebook: uma linha por cartão; tela larga: três lado a lado */}
        <ul className="relative grid gap-2.5 xl:grid-cols-3 xl:gap-3">
          {FEATURES.map((f) => (
            <li key={f.key} className="login-feature flex items-start gap-3 xl:block">
              <Icon name={f.icon} size={20} className="mt-0.5 xl:mt-0" />
              <div>
                <p className="text-sm font-bold leading-tight xl:mt-2">{t(`painel.${f.key}`)}</p>
                <p className="mt-1 text-xs font-semibold leading-snug text-white/85">{t(`painel.${f.key}Texto`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Palco
        kind={mascot}
        onToque={tapMascot}
        reacao={motion === "mascot-float" ? null : `${motion}#${mascotKey}`}
        brilhos={sparkles}
      >
        <Cena
          key={view}
          pose={cena.pose}
          humor={mood}
          olhar={look}
          titulo={titulo}
          tituloOculto={view === "start"}
          texto={texto}
          topo={topo}
          acoes={corpo.acoes}
        >
          {corpo.children}
        </Cena>
      </Palco>
    </div>
  );
}
