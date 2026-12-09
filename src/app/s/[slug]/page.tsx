import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { loadPublicPage } from "@/features/public-booking/public";
import { BookingFlow } from "./BookingFlow";

// Mesma leitura para a página e para o título: `cache` faz uma consulta só por pedido
const getPage = cache(async (slug: string) => loadPublicPage(slug, new Date()));

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const page = await getPage(slug);
  return { title: page?.name ?? "Agendamento online", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Link público do estabelecimento: o cliente marca sozinho, sem login (o endereço é a única credencial). */
export default function PublicBookingPage({ params }: PageProps<"/s/[slug]">) {
  return (
    <Suspense fallback={<p className="p-8 text-center text-base font-semibold text-muted">Carregando…</p>}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: { params: PageProps<"/s/[slug]">["params"] }) {
  await connection();
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) notFound();
  // O id do estabelecimento fica no servidor: o cliente só recebe o que a tela precisa
  return <BookingFlow slug={slug} salon={page.name} contactPhone={page.contactPhone} services={page.services} />;
}
