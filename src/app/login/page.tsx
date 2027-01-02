import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SHARE_DESCRIPTION, shareMeta } from "@/lib/share-meta";
import { Suspense } from "react";
import { cookies, headers } from "next/headers";
import { SEG_COOKIE, loginMascot } from "@/lib/segment-device";
import { MascotSync } from "@/components/brand/MascotSync";
import { PRIVACY_URL, SITE_URL, TERMS_URL } from "@/lib/legal";
import { PlayBadge } from "@/features/install/PlayBadge";
import { AppStoreBadge } from "@/features/install/AppStoreBadge";
import { StoreGate } from "@/features/install/StoreGate";
import { loginBadges, storeToOffer } from "@/features/install/store-gate";
import { BrowserOnly } from "@/features/install/BrowserOnly";
import { isIosStoreApp, isNativeShell } from "@/features/install/platform";
import { appleConfig } from "@/features/auth/apple";
import { INVITE_COOKIE } from "@/features/team/invite";
import { teamInvitePreview } from "@/features/team/invite-server";
import { LaunchNotice } from "@/features/launch/LaunchNotice";
import { CONTA_COOKIE } from "@/features/launch/conta-no-aparelho";
import { GlassSync } from "@/features/glass/GlassSync";
import { GLASS_COOKIE, glassOnDevice } from "@/features/glass/aparelho";
import { ClearOfflineCopy } from "@/features/offline/OfflineCopy";
import { PalcoEspera } from "@/components/entrada/PalcoEspera";
import { PassagemEntrada } from "@/components/entrada/PassagemEntrada";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Entrar",
  ...shareMeta("bubbly · agenda do seu estabelecimento", SHARE_DESCRIPTION, "/login"),
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense
      fallback={
        <main>
          <PalcoEspera rotulo="Carregando a entrada" mascote={false} />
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
  // Celular no navegador vê "Baixe o Bubbly" antes do formulário (a regra está em storeToOffer)
  const userAgent = (await headers()).get("user-agent") ?? "";
  const store = storeToOffer({
    userAgent,
    params,
    hasInvite: jar.has(INVITE_COOKIE),
  });
  const inApp = isNativeShell(userAgent);
  // "Entrar com e-mail" do convite: o login diz de quem é o convite e já leva o e-mail dele
  const token = params.convite ? jar.get(INVITE_COOKIE)?.value : undefined;
  const preview = token ? await teamInvitePreview(token) : null;
  const invite = preview?.state === "valid" ? { salon: preview.salon, email: preview.email } : null;
  const badges = loginBadges(userAgent);
  const t = await getTranslations("login");
  return (
    <LocaleProvider>
      <StoreGate store={store} mascot={mascot}>
        <main data-mascot={mascot}>
          <MascotSync value={mascot} persist={false} />
          <ClearOfflineCopy />
          <PassagemEntrada />
          {/* Aparelho em que a conta com a chave já entrou vê o vidro aqui também */}
          <GlassSync on={glassOnDevice(jar.get(GLASS_COOKIE)?.value)} />
          {/* No desktop o LoginForm monta as duas colunas: painel do mascote à esquerda, formulário à direita */}
          <LoginForm mascot={mascot} inApp={inApp} apple={appleConfig() !== null} invite={invite}>
            <p className="text-center text-xs font-semibold text-muted [text-wrap:balance]">
              {t("concorda")}
            </p>
            {/* Só para quem ainda não tem conta: some no aparelho em que alguém já entrou e no convite da equipe */}
            {jar.has(CONTA_COOKIE) || invite ? null : <LaunchNotice className="mt-2" iosStore={isIosStoreApp(userAgent)} />}
            <nav className="flex justify-center gap-5 pt-2 text-xs font-semibold text-muted">
              <BrowserOnly inApp={inApp}>
                <a href={SITE_URL} className="min-h-11 content-center">
                  {t("voltarSite")}
                </a>
              </BrowserOnly>
              <a href={PRIVACY_URL} className="min-h-11 content-center">
                {t("privacidade")}
              </a>
              <a href={TERMS_URL} className="min-h-11 content-center">
                {t("termos")}
              </a>
            </nav>
            {/* Discreto, no fim da página (um só lugar, em todos os passos do formulário). Fora do app da loja */}
            {badges.length ? (
              <BrowserOnly inApp={inApp}>
                <div className="flex flex-wrap items-center justify-center gap-3 pb-2">
                  {badges.includes("apple") ? <AppStoreBadge height={45} /> : null}
                  {badges.includes("google") ? <PlayBadge width={150} /> : null}
                </div>
              </BrowserOnly>
            ) : null}
          </LoginForm>
        </main>
      </StoreGate>
    </LocaleProvider>
  );
}
