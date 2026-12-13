import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadProfileView } from "@/features/clients/profile-link";
import { ProfileForm } from "@/features/clients/ProfileForm";

export const metadata: Metadata = {
  title: "Complete seu cadastro",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Link da 1ª mensagem de agendamento: o cliente confere o nome e diz o aniversário, sem login (o token é a credencial). */
export default function ProfilePage({ params }: PageProps<"/c/[token]">) {
  return (
    <Suspense fallback={<p className="p-8 text-center text-base font-semibold text-muted">Carregando…</p>}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: { params: PageProps<"/c/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const view = await loadProfileView(token);
  if (view.state === "invalid") notFound();
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center gap-4 px-5 py-8">
      {view.state === "expired" ? (
        <section className="glass grid gap-2 rounded-[1.75rem] p-6 text-center" data-testid="profile-expired">
          <h1 className="text-xl font-bold">Este link venceu</h1>
          <p className="font-semibold text-muted">Peça um novo para {view.salon || "o estabelecimento"}.</p>
        </section>
      ) : (
        <ProfileForm token={token} salon={view.salon} name={view.name} birthday={view.birthday} />
      )}
    </main>
  );
}
