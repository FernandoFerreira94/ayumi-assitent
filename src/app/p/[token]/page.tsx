import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { mpEnabled } from "@/features/payments/accounts";
import { loadPayView } from "@/features/payments/pay-page";
import { PayClient } from "@/features/payments/ui/PayClient";

export const metadata: Metadata = {
  title: "Pagamento do sinal",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Link do sinal que vai no WhatsApp: a cliente paga por Pix ou cartão, sem login (o token é a credencial). */
export default function PayPage({ params }: PageProps<"/p/[token]">) {
  return (
    <Suspense fallback={<p className="p-8 text-center text-base font-semibold text-muted">Carregando…</p>}>
      <PayBody params={params} />
    </Suspense>
  );
}

async function PayBody({ params }: { params: PageProps<"/p/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  if (!mpEnabled()) notFound();
  const view = await loadPayView(token);
  if (!view) notFound();
  return <PayClient token={token} view={view} />;
}
