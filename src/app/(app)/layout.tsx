import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { BondSync } from "@/components/brand/BondSync";
import { MascotSync } from "@/components/brand/MascotSync";
import { SegmentSync } from "@/components/brand/SegmentSync";
import { SiriLink } from "@/features/native/SiriLink";
import { OfflineCopy } from "@/features/offline/OfflineCopy";
import { WidgetLink } from "@/features/native/WidgetLink";
import { PushResync } from "@/features/push/PushResync";
import { segmentOf } from "@/lib/segment-device";
import { DEFAULT_MASCOT, isMascotKind } from "@/components/brand/mascots";
import { getDb, withTenant } from "@/db/client";
import { BarraSlot } from "@/features/duet/BarraSlot";
import { AoVivo } from "@/features/conversa/AoVivo";
import { DuetSync } from "@/features/duet/DuetSync";
import { MenuSlot } from "@/features/duet/MenuSlot";
import { MoverHost } from "@/features/duet/mover";
import { Palco } from "@/features/duet/Palco";
import { TopoSlot } from "@/features/duet/TopoSlot";
import { duetEnabled } from "@/features/duet/flag";
import "@/features/duet/duet.css";
import { GlassSync } from "@/features/glass/GlassSync";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { LocaleSync } from "@/i18n/LocaleSync";
import { effectiveLocale, languagesEnabled } from "@/i18n/flag";
import { glassEnabled, glassPreview } from "@/features/glass/flag";
import { OfflineBanner } from "@/components/feedback/OfflineBanner";
import { NavHistory } from "@/components/nav/BackButton";
import { Shortcuts } from "@/components/nav/Shortcuts";
import { SideNavSlot } from "@/components/nav/SideNavSlot";
import { TabBarSlot } from "@/components/nav/TabBarSlot";
import { iosStoreRequest } from "@/features/install/server";
import { entryPending } from "@/features/onboarding/server";
import { needsSetup } from "@/features/team/core";
import { AjudaAoSegurar } from "@/features/ajuda-acoes/AjudaAoSegurar";
import { QuickBook } from "@/features/appointments/QuickBook";
import { SellHost } from "@/features/sales/ui/SellHost";
import { RecentActionsHost } from "@/features/recent-actions/RecentActionsHost";
import { ReturnPrompt } from "@/features/returns/ReturnPrompt";
import { ConversationHost } from "@/features/messaging/ConversationHost";
import { NoticeHost } from "@/features/owner-notices/NoticeHost";
import { SearchHost } from "@/features/search/SearchHost";
import { ProofHost } from "@/features/deposit-proofs/ProofHost";
import { LooseRequestHost } from "@/features/loose-requests/LooseRequestHost";
import { TourGate } from "@/features/tour/TourGate";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { requireSession } from "@/lib/session";
import { billingEnabled } from "@/features/billing/flags";
import { ReadOnlyBanner } from "@/features/shell/ReadOnlyBanner";
import { TrialBanner } from "@/features/shell/TrialBanner";
import { UsageBanner } from "@/features/shell/UsageBanner";
import { isNativeShell } from "@/features/install/platform";
import { paidByBubbly, type WaTenant } from "@/features/messaging/provider";
import { loadUsageView } from "@/features/whatsapp/usage-view";
import { errCode, log } from "@/lib/log";
import { planKeySql } from "@/features/billing/plan-before";
import { planNotice, type PlanKey } from "@/features/billing/plan-change";
import { PlanNoticeDialog } from "@/features/billing/ui/PlanNoticeDialog";
import { trialInfo } from "@/features/billing/trial";
import { can, type Role } from "@/features/team/permissions";
import { tenantInCourtesy } from "@/features/billing/view";

// Saldo que não dá para ler vai para o log: a faixa some, a tela continua
async function usageFor(tenantId: string, paysPlan: boolean) {
  try {
    const native = isNativeShell((await headers()).get("user-agent") ?? "");
    return await loadUsageView(tenantId, { paysPlan, native });
  } catch (e) {
    log("error", "wa_usage_banner_failed", { tenantId, ...errCode(e) });
    return null;
  }
}

// Valida a sessão no servidor sem bloquear o shell (dock e faixa offline ficam estáticos).
// Aproveita para alinhar o mascote/cores do aparelho com o escolhido em Meu perfil, e lembrar se o salão é barbearia.
// Quem ainda não fez a entrada (dados do salão, horários, avisos, agenda, localização) ou está com o perfil incompleto vai para ela.
async function AuthGate({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const iosStore = await iosStoreRequest();
  const [rows, pending] = await Promise.all([
    getDb().execute<{
      mascot: string;
      mascot_formal: boolean;
      bond_days: number;
      role: Role;
      segments: string[] | null;
      read_only_since: Date | null;
      purge_at: Date | null;
      closed_at: Date | null;
      tenant_id: string;
      trial_ends_at: Date;
      has_live_sub: boolean;
      has_canceled_sub: boolean;
      billing_test: boolean;
      professional_id: string | null;
      whatsapp_provider: WaTenant["provider"];
      plan_before: string | null;
      plan_key: PlanKey;
      has_agenda: boolean;
      locale: string | null;
    }>(
      sql`select m.mascot, m.locale, m.mascot_formal, coalesce((select b.days from mascot_bonds b where b.user_id = m.user_id and b.mascot = m.mascot), 0) as bond_days, m.role, m.tenant_id, m.professional_id, t.segments, t.read_only_since, t.purge_at, t.closed_at, t.trial_ends_at, t.billing_test, t.whatsapp_provider,
        t.plan_before, ${planKeySql} as plan_key,
        (t.addon_agenda_automatica and (t.addon_agenda_ate is null or t.addon_agenda_ate > now())) or exists (select 1 from billing_subscriptions s
          where s.tenant_id = t.id and s.auto_agenda and s.status in ('active', 'past_due')) as has_agenda,
        exists (select 1 from billing_subscriptions s where s.tenant_id = t.id and (
          s.status in ('active', 'past_due')
          or (s.status = 'pending' and s.created_at > now() - interval '24 hours')
          or (s.status = 'canceled' and s.current_period_end > now()))) as has_live_sub,
        exists (select 1 from billing_subscriptions s where s.tenant_id = t.id and s.status = 'canceled') as has_canceled_sub
        from memberships m join tenants t on t.id = m.tenant_id where m.user_id = ${session.user.id} limit 1`,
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
  // Assinar e reativar é só da dona: a equipe vê o aviso de só consulta sem o link, e não vê o do teste
  const paysPlan = !!rows[0] && can(rows[0].role, "billing.manage");
  // Faixa dos últimos 3 dias do teste: só com a cobrança ligada, conta normal, sem assinatura vigente e sem cortesia
  const trial = rows[0] && paysPlan && billing && !closed && !readOnly && !rows[0].has_live_sub ? trialInfo(new Date(rows[0].trial_ends_at), new Date()) : null;
  const showTrial = !!trial?.lastDays && (!!rows[0].billing_test || !(await tenantInCourtesy(rows[0].tenant_id)));
  // Só quem tem o envio pago pela Bubbly ganha a consulta do saldo; conta só para consulta mostra só o aviso dela
  const usage = me && !readOnly && paidByBubbly(me.whatsapp_provider) ? await usageFor(me.tenant_id, paysPlan) : null;
  // Aviso de mudança de plano: só a responsável vê, e não em conta só para consulta
  const notice =
    me && paysPlan && !readOnly
      ? planNotice(me.plan_before, me.plan_key, { agenda: me.has_agenda, officialWhatsapp: paidByBubbly(me.whatsapp_provider) })
      : null;
  return (
    <LocaleProvider>
      {readOnly ? (
        <ReadOnlyBanner
          until={rows[0]?.purge_at ? new Date(rows[0].purge_at) : null}
          cta={!paysPlan ? null : rows[0]?.has_canceled_sub ? "Reativar" : "Assinar"}
          iosStore={iosStore}
        />
      ) : null}
      {showTrial && rows[0] ? <TrialBanner trialEndsAt={new Date(rows[0].trial_ends_at)} lastDay={trial!.lastDay} iosStore={iosStore} /> : null}
      {usage ? <UsageBanner view={usage} paysPlan={paysPlan} /> : null}
      {rows[0] ? <PushResync /> : null}
      <GlassSync on={glassEnabled(session.user.id)} preview={glassPreview(session.user.id)} />
      <DuetSync on={duetEnabled(session.user.id)} />
      {duetEnabled(session.user.id) ? <AoVivo /> : null}
      <MascotSync value={isMascotKind(mascot) ? mascot : DEFAULT_MASCOT} />
      {rows[0] ? <LocaleSync value={effectiveLocale(rows[0].locale, languagesEnabled(session.user.id))} /> : null}
      {rows[0] ? <BondSync initial={{ days: rows[0].bond_days, formal: rows[0].mascot_formal }} /> : null}
      {rows[0] ? <WidgetLink owner={`${rows[0].tenant_id}:${session.user.id}`} /> : null}
      {rows[0] ? <SiriLink owner={`${rows[0].tenant_id}:${session.user.id}`} /> : null}
      {rows[0] ? <OfflineCopy owner={`${rows[0].tenant_id}:${session.user.id}`} /> : null}
      {rows[0] ? <SegmentSync value={segmentOf(rows[0].segments)} /> : null}
      {children}
      {notice ? <PlanNoticeDialog notice={notice} /> : null}
    </LocaleProvider>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <OfflineBanner />
      <MenuSlot />
      {/* Com o menu do Duet aberto, a página, o topo e a barra recuam juntos; fechado, é só um invólucro sem estilo */}
      <Palco
        casca={
          <>
            <TopoSlot />
            <BarraSlot />
          </>
        }
      >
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
      </Palco>
      <TabBarSlot />
      <NavHistory />
      <MoverHost />
      <Suspense fallback={null}>
        <Shortcuts />
      </Suspense>
      <Suspense fallback={null}>
        <QuickBook />
        <SellHost />
      </Suspense>
      {/* "Últimas ações": o que a própria pessoa fez, com Desfazer, por cima de qualquer tela */}
      <Suspense fallback={null}>
        <RecentActionsHost />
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
      {/* Cliente pediu para remarcar/cancelar por mensagem solta: alerta até a profissional tratar o pedido */}
      <LooseRequestHost />
      {/* Segurar um botão de ação explica o que ela faz, por cima de qualquer tela ou folha */}
      <AjudaAoSegurar />
    </>
  );
}
