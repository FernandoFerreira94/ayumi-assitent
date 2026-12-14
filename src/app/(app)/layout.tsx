import { Suspense } from "react";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { MascotSync } from "@/components/brand/MascotSync";
import { SegmentSync } from "@/components/brand/SegmentSync";
import { segmentOf } from "@/lib/segment-device";
import { DEFAULT_MASCOT, isMascotKind } from "@/components/brand/mascots";
import { getDb, withTenant } from "@/db/client";
import { OfflineBanner } from "@/components/feedback/OfflineBanner";
import { NavHistory } from "@/components/nav/BackButton";
import { Shortcuts } from "@/components/nav/Shortcuts";
import { SideNavSlot } from "@/components/nav/SideNavSlot";
import { TabBarSlot } from "@/components/nav/TabBarSlot";
import { entryPending } from "@/features/onboarding/server";
import { needsSetup } from "@/features/team/core";
import { QuickBook } from "@/features/appointments/QuickBook";
import { ReturnPrompt } from "@/features/returns/ReturnPrompt";
import { ConversationHost } from "@/features/messaging/ConversationHost";
import { NoticeHost } from "@/features/owner-notices/NoticeHost";
import { SearchHost } from "@/features/search/SearchHost";
import { ProofHost } from "@/features/deposit-proofs/ProofHost";
import { TourGate } from "@/features/tour/TourGate";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { requireSession } from "@/lib/session";
import { billingEnabled } from "@/features/billing/flags";
import { ReadOnlyBanner } from "@/features/shell/ReadOnlyBanner";

// Valida a sessão no servidor sem bloquear o shell (dock e faixa offline ficam estáticos).
// Aproveita para alinhar o mascote/cores do aparelho com o escolhido em Meu perfil, e lembrar se o salão é barbearia.
// Quem ainda não fez a entrada (dados do salão, horários, avisos, agenda, localização) ou está com o perfil incompleto vai para ela.
async function AuthGate({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const [rows, pending] = await Promise.all([
    getDb().execute<{
      mascot: string;
      segments: string[] | null;
      read_only_since: Date | null;
      purge_at: Date | null;
      closed_at: Date | null;
      billing_test: boolean;
      role: string;
      tenant_id: string;
      professional_id: string | null;
    }>(
      sql`select m.role, m.tenant_id, m.professional_id, m.mascot, t.segments, t.read_only_since, t.purge_at, t.closed_at, t.billing_test from memberships m join tenants t on t.id = m.tenant_id where m.user_id = ${session.user.id} limit 1`,
    ),
    entryPending(session.user.id),
  ]);
  // Com a cobrança desligada nada do pós-cancelamento age, a não ser na conta de teste
  const billing = billingEnabled() || !!rows[0]?.billing_test;
  const closed = billing && !!rows[0]?.closed_at;
  const readOnly = billing && !closed && !!rows[0]?.read_only_since;
  // Conta encerrada vem antes da entrada: o estabelecimento voltou vazio e o perfil está incompleto de propósito
  if (pending && !closed) redirect("/primeiro-acesso");
  const mascot = rows[0]?.mascot;
  // A tela "Conta encerrada" fica fora deste layout (sem barra de navegação): qualquer tela do app leva até ela
  if (closed) redirect("/conta-encerrada");
  // Profissional convidado confere os dados antes de entrar. Conta só para consulta não grava, então não trava aqui
  const me = rows[0];
  if (me?.role === "professional" && me.professional_id && !readOnly) {
    if (await withTenant(me.tenant_id, (tx) => needsSetup(tx, me.professional_id!))) redirect("/boas-vindas");
  }
  return (
    <>
      {readOnly ? <ReadOnlyBanner until={rows[0]?.purge_at ? new Date(rows[0].purge_at) : null} /> : null}
      <MascotSync value={isMascotKind(mascot) ? mascot : DEFAULT_MASCOT} />
      {rows[0] ? <SegmentSync value={segmentOf(rows[0].segments)} /> : null}
      {children}
    </>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <OfflineBanner />
      <div className="md:flex">
        <SideNavSlot />
        <div className="min-w-0 flex-1">
          <Suspense
            fallback={
              <LoadingRegion label="Verificando seu acesso">
                <Skeleton className="h-8 w-40" />
                <Skeleton className="h-24 w-full" />
              </LoadingRegion>
            }
          >
            <AuthGate>{children}</AuthGate>
          </Suspense>
        </div>
      </div>
      <TabBarSlot />
      <NavHistory />
      <Suspense fallback={null}>
        <Shortcuts />
      </Suspense>
      <Suspense fallback={null}>
        <QuickBook />
      </Suspense>
      <ReturnPrompt />
      {/* Lupa do topo, campo do menu e Ctrl+K: busca de telas, seções e folhas por cima da tela atual */}
      <Suspense fallback={null}>
        <SearchHost />
      </Suspense>
      <Suspense fallback={null}>
        <TourGate />
      </Suspense>
      {/* ?conversa=<cliente>: notificação e sino abrem a conversa por cima da tela atual */}
      <Suspense fallback={null}>
        <ConversationHost />
      </Suspense>
      {/* ?aviso=<id>: roteiro da semana e mensagem pronta das datas comemorativas */}
      <Suspense fallback={null}>
        <NoticeHost />
      </Suspense>
      {/* Comprovante do sinal que a IA não confirmou sozinha: alerta ao abrir o app até a profissional decidir */}
      <ProofHost />
    </>
  );
}
