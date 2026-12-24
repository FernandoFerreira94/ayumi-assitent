import type { Metadata } from "next";
import { SHARE_DESCRIPTION, shareMeta } from "@/lib/share-meta";
import { Suspense } from "react";
import { cookies, headers } from "next/headers";
import { SEG_COOKIE, loginMascot } from "@/lib/segment-device";
import { MascotSync } from "@/components/brand/MascotSync";
import { PRIVACY_URL, SITE_URL, TERMS_URL } from "@/lib/legal";
import { PlayBadge } from "@/features/install/PlayBadge";
import { AndroidGate } from "@/features/install/AndroidGate";
import { shouldOfferStore, showLoginBadge } from "@/features/install/android-gate";
import { BrowserOnly } from "@/features/install/BrowserOnly";
import { isIosStoreApp, isNativeShell } from "@/features/install/platform";
import { appleConfig } from "@/features/auth/apple";
import { INVITE_COOKIE } from "@/features/team/invite";
import { LaunchNotice } from "@/features/launch/LaunchNotice";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Entrar",
  ...shareMeta("bubbly · agenda do seu estabelecimento", SHARE_DESCRIPTION, "/login"),
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-6">
          <div className="skel h-13 w-full rounded-2xl" aria-hidden="true" />
        </main>
      }
    >
      <Login searchParams={searchParams} />
    </Suspense>
  );
}

/** Login com a Bolha e as cores da marca; aparelho de barbearia (cookie ou ?seg= do site) vê o Topete. */
async function Login({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const seg = params.seg;
  const jar = await cookies();
  const mascot = loginMascot(typeof seg === "string" ? seg : jar.get(SEG_COOKIE)?.value);
  // Android no navegador vê "Baixe o Bubbly" antes do formulário (a regra está em shouldOfferStore)
  const userAgent = (await headers()).get("user-agent") ?? "";
  const offerStore = shouldOfferStore({
    userAgent,
    params,
    hasInvite: jar.has(INVITE_COOKIE),
  });
  const inApp = isNativeShell(userAgent);
  return (
    <AndroidGate offer={offerStore} mascot={mascot}>
      <main data-mascot={mascot}>
        <MascotSync value={mascot} persist={false} />
        {/* No desktop o LoginForm monta as duas colunas: painel do mascote à esquerda, formulário à direita */}
        <LoginForm mascot={mascot} inApp={inApp} apple={appleConfig() !== null}>
          <LaunchNotice className="mt-6" iosStore={isIosStoreApp(userAgent)} />
          <p className="pt-6 text-center text-xs text-muted">
            Ao entrar, você concorda com os Termos de uso e a Política de Privacidade.
          </p>
          <nav className="flex justify-center gap-5 pt-2 text-xs font-semibold text-muted">
            <BrowserOnly inApp={inApp}>
              <a href={SITE_URL} className="min-h-11 content-center">
                Voltar ao site
              </a>
            </BrowserOnly>
            <a href={PRIVACY_URL} className="min-h-11 content-center">
              Privacidade
            </a>
            <a href={TERMS_URL} className="min-h-11 content-center">
              Termos de uso
            </a>
          </nav>
          {/* Discreto, no fim da página (um só lugar, em todos os passos do formulário). Fora do iPhone e do app da loja */}
          {showLoginBadge(userAgent) ? (
            <BrowserOnly inApp={inApp}>
              <PlayBadge width={150} className="mx-auto block w-fit pb-2" />
            </BrowserOnly>
          ) : null}
        </LoginForm>
      </main>
    </AndroidGate>
  );
}
