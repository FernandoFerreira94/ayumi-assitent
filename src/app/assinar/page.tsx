import type { Metadata } from "next";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { suggestedPlan } from "@/features/billing/buyable";
import { checkoutOpen } from "@/features/billing/flags";
import { countActiveProfessionals } from "@/features/billing/seats";
import { parseSiteChoice } from "@/features/billing/site-choice";
import { checkoutOpenFor } from "@/features/billing/tenant-flag";
import { trialEndFor } from "@/features/billing/trial";
import { PayPage } from "@/features/billing/ui/PayPage";
import { loadPaid, loadPlanView } from "@/features/billing/view";
import { nativeShellRequest } from "@/features/install/server";
import { canAs } from "@/features/team/permissions";
import { getSession } from "@/lib/session";
import { findMembership } from "@/lib/tenant";

export const metadata: Metadata = { title: "Assinar", robots: { index: false } };

export default function AssinarPage({ searchParams }: PageProps<"/assinar">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-6">
          <div className="skel h-13 w-full rounded-2xl" aria-hidden="true" />
        </main>
      }
    >
      <Assinar searchParams={searchParams} />
    </Suspense>
  );
}

/** Página pública: quem não entrou vê o plano, sem ser mandado ao login. */
async function Assinar({ searchParams }: Pick<PageProps<"/assinar">, "searchParams">) {
  const params = await searchParams;
  const native = await nativeShellRequest();
  const session = await getSession();
  const me = session ? await findMembership() : null;
  const owner = !!me && canAs(me, "billing.manage");

  // Plano e conta só interessam (e só são lidos) para o dono
  let accountClosed = false;
  let open = checkoutOpen();
  let view = null;
  let paid = null;
  if (session && me && owner) {
    const [t] = await getDb().select({ closedAt: tenants.closedAt }).from(tenants).where(eq(tenants.id, me.tenantId));
    accountClosed = !!t?.closedAt;
    open = await checkoutOpenFor(me.tenantId);
    view = await loadPlanView(me.tenantId, session.user.email);
    paid = await loadPaid(me.tenantId, new Date());
  }

  const now = new Date();
  // Visitante ainda não tem conta: a data é a do teste de quem se cadastrar agora
  const trialEndsAt = me ? (view?.trialEndsAt ?? null) : trialEndFor(now).toISOString();
  const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));

  const accountPlan = view?.accountPlan ?? "individual";
  let choice = parseSiteChoice(query, accountPlan);
  // Conta Empresa sem escolha no link: já vem a faixa do tamanho da equipe
  if (!choice && me && accountPlan === "empresa") {
    const team = await withTenant(me.tenantId, countActiveProfessionals);
    choice = { planId: suggestedPlan(accountPlan, team), interval: "month", autoAgenda: false };
  }

  return (
    <PayPage
      native={native}
      logged={!!me}
      owner={owner}
      accountClosed={accountClosed}
      open={open}
      returned={query.get("voltou") === "1"}
      yearlyReturn={query.get("voltou") === "anual"}
      noStudio={!!session && !me}
      view={view}
      choice={choice}
      trialEndsAt={trialEndsAt}
      paidUntil={paid?.until.toISOString() ?? null}
      paidApproved={!!paid?.approved}
      serverNow={now.toISOString()}
    />
  );
}
