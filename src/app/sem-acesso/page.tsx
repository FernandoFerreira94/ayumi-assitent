import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { redirect } from "next/navigation";
import { Mascot } from "@/components/brand/Mascot";
import { LeaveAccount } from "@/components/nav/LeaveAccount";
import { hasMembershipRow, membershipOf } from "@/features/team/membership";
import { isEmailAllowed } from "@/lib/allowed-emails";
import { requireSession } from "@/lib/session";
import { StartOwnStudio } from "./StartOwnStudio";

export const metadata: Metadata = { title: "Sem estabelecimento", robots: { index: false } };

/**
 * Login válido sem acesso a estabelecimento nenhum: a dona excluiu a conta, ou o profissional foi desativado. Fica fora
 * do layout do app e NÃO usa `requireTenant` (que manda para cá).
 */
export default async function SemAcessoPage() {
  const { user } = await requireSession();
  if (await membershipOf(user.id)) redirect("/agenda");
  const deactivated = await hasMembershipRow(user.id);
  const t = await getTranslations("login.semAcesso");
  return (
    <LocaleProvider>
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),24px)]">
      <div className="grid justify-items-center gap-2 text-center">
        <Mascot size={96} />
        <h1 className="text-balance text-2xl font-bold">
          {deactivated ? t("desativado") : t("nenhum")}
        </h1>
        <p className="text-base font-semibold text-muted">
          {deactivated ? t("desativadoTexto") : t("nenhumTexto")}
        </p>
        <p className="break-all text-sm font-semibold text-muted">{user.email}</p>
      </div>
      <div className="grid gap-3">
        {/* Cadastro fechado (ALLOWED_EMAILS): o botão só daria erro, então não aparece */}
        {!deactivated && isEmailAllowed(user.email) ? <StartOwnStudio /> : null}
        <LeaveAccount />
      </div>
    </main>
    </LocaleProvider>
  );
}
