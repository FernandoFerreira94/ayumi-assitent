import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { linkGlass } from "@/features/public-booking/glass";
import { loadClientHome } from "@/features/public-booking/home";
import { pendingRating } from "@/features/public-booking/rating";
import { deviceCookieName } from "@/features/public-booking/identity";
import { loadPublicPage } from "@/features/public-booking/public";
import { BookingFlow } from "./BookingFlow";
import { LinkGlassProvider } from "@/features/public-booking/LinkGlass";
import { parsePreselect } from "./preselect";

// Mesma leitura para a página e para o título: `cache` faz uma consulta só por pedido
const getPage = cache(async (slug: string) => loadPublicPage(slug, new Date()));

export async function generateMetadata({ params }: PageProps<"/s/[slug]">): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const page = await getPage(slug);
  return { title: page?.name ?? "Agendamento online", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Link público do estabelecimento: o cliente marca sozinho, sem login (o endereço é a única credencial). */
export default function PublicBookingPage({ params, searchParams }: PageProps<"/s/[slug]">) {
  return (
    <Suspense fallback={<p className="p-8 text-center text-base font-semibold text-muted">Carregando…</p>}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({
  params,
  searchParams,
}: {
  params: PageProps<"/s/[slug]">["params"];
  searchParams: PageProps<"/s/[slug]">["searchParams"];
}) {
  await connection();
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) notFound();
  // O token do aparelho lembrado fica só no servidor: o cliente recebe apenas o resumo (`home`)
  const token = (await cookies()).get(deviceCookieName(slug))?.value;
  const [home, glass] = await Promise.all([token ? loadClientHome(slug, token, new Date()) : null, linkGlass(page.tenantId)]);
  const rating = glass && token && home ? await pendingRating(slug, token, new Date()) : null;
  const preselect = parsePreselect(await searchParams);
  // O id do estabelecimento fica no servidor: o cliente só recebe o que a tela precisa
  return (
    <LinkGlassProvider value={glass}>
      <BookingFlow
        slug={slug}
        salon={page.name}
        contactPhone={page.contactPhone}
        windowDays={page.windowDays}
        waitlistOn={page.waitlistOn}
        services={page.services}
        info={page.info}
        home={home}
        rating={rating}
        preselect={preselect}
      />
    </LinkGlassProvider>
  );
}
