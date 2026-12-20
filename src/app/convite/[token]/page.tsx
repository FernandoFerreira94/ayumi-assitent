import type { Metadata } from "next";
import { Wordmark } from "@/components/brand/Wordmark";
import { teamInvitePreview } from "@/features/team/invite-server";
import { membershipOf } from "@/features/team/membership";
import { getSession } from "@/lib/session";
import { ERROR_MESSAGES } from "@/lib/errors";
import { InviteConfirm, InviteLeave } from "./InviteConfirm";
import { InviteStart } from "./InviteStart";

const BOND_LABEL = { employee: "CLT", partner: "Parceria", rent: "Aluguel de espaço" } as const;

export const metadata: Metadata = { title: "Convite", robots: { index: false } };

/**
 * Página do convite. Sem login: mostra o salão e leva ao Google ou ao e-mail (o token vai num cookie). Com login:
 * pergunta "Entrar na equipe de ...?" e só entra no salão se a pessoa confirmar (validado de novo no servidor).
 * Não vaza nada além do necessário.
 */
export default async function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, session] = await Promise.all([teamInvitePreview(token), getSession()]);
  const member = session ? await membershipOf(session.user.id) : null;

  const problem = !invite
    ? ERROR_MESSAGES.INVITE_INVALID
    : invite.state === "expired"
      ? ERROR_MESSAGES.INVITE_EXPIRED
      : invite.state === "used"
        ? ERROR_MESSAGES.INVITE_USED
        : session && member
          ? ERROR_MESSAGES.INVITE_HAS_SALON
          : null;

  const who = invite?.profession
    ? `como ${invite.profession}${invite.bond ? ` (${BOND_LABEL[invite.bond]})` : ""}`
    : invite?.role === "professional" && invite.professionalName
      ? `como ${invite.professionalName}`
      : invite?.role === "admin"
        ? "como gerente"
        : invite?.role === "reception"
          ? "na recepção"
          : "";

  return (
    <main
      data-mascot="bolha"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),24px)]"
    >
      <h1 className="text-center text-4xl">
        <Wordmark />
      </h1>
      {problem ? (
        <>
          <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-center text-sm font-semibold text-fail">
            {problem}
          </p>
          {/* Logada: tira o convite do caminho e segue (conta sem salão ganha o próprio estúdio) */}
          {session ? <InviteLeave label="Continuar" /> : null}
        </>
      ) : session ? (
        <>
          <div className="grid gap-1 text-center">
            <p className="text-2xl font-bold">Entrar na equipe de {invite!.salon}?</p>
            <p className="text-base font-semibold text-muted">
              {who ? `Você vai entrar ${who}. ` : ""}A conta {session.user.email} passa a ver a agenda deste estabelecimento.
            </p>
          </div>
          <InviteConfirm token={token} expected={invite!.email} current={session.user.email} />
        </>
      ) : (
        <>
          <div className="grid gap-1 text-center">
            <p className="text-2xl font-bold">Você recebeu um convite!</p>
            <p className="text-base font-semibold text-muted">
              {invite!.salon} quer você na equipe {who}. Depois de entrar, você confirma o convite.
            </p>
            {invite!.email ? (
              <p className="mx-auto mt-2 break-all rounded-full bg-soft px-4 py-2 text-sm font-bold text-primary-text">
                Entre com {invite!.email}
              </p>
            ) : null}
          </div>
          <InviteStart token={token} />
        </>
      )}
    </main>
  );
}
