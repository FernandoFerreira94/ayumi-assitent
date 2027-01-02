import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { connection, userAgent } from "next/server";
import { Suspense } from "react";
import { BirthdayBox } from "@/features/clients/BirthdayBox";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { dayBriefing } from "@/features/appointments/briefing";
import { concludePastOnOpen } from "@/features/appointments/auto-done-run";
import { forecastCents, listDay, ownerMoneyRows, receivedCents } from "@/features/appointments/core";
import { DaySchedule } from "@/features/appointments/DaySchedule";
import { DayHero } from "@/features/appointments/DayHero";
import { AgendaTabs } from "@/features/dashboard/AgendaTabs";
import { loadMascotFacts } from "@/features/dashboard/mascot-facts";
import { duetEnabled } from "@/features/duet/flag";
import { loadDrawer } from "@/features/dashboard/drawer";
import { NextDrawer } from "@/features/dashboard/NextDrawer";
import { BoxSkeleton, DeskKpis, DeskNext, DeskSide, DeskWeek } from "@/features/dashboard/Desk";
import { glassEnabled } from "@/features/glass/flag";
import { PlatformNotices } from "@/features/support/ui/PlatformNotices";
import { addDays, dayRange, formatDayTitle, greeting, isDateStr, todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";
import { loadAgendaScope } from "@/features/team/agenda-scope-server";
import { ownAgendaId } from "@/features/team/permissions";
import { canSeeDayMoney, canSeeMoney } from "@/features/team/access";
import { ProfessionalFilter } from "@/features/team/ProfessionalFilter";
import { clientScopeOf } from "@/features/clients/scope-server";
import { TeamSetupSlot } from "@/features/team/TeamSetupSlot";

export const metadata: Metadata = { title: "Painel" };

/**
 * Painel. No celular: a Bolha com os ganhos do dia, a faixa da semana e o horário do dia (arrastar para
 * remarcar). No tablet/desktop vira um painel do sistema todo: números da semana e do mês, próxima cliente,
 * agenda em Dia/Semana, mini mês, pendências, retornos, vagas e atalhos. Mês e ano completos ficam em /calendario.
 */
export default async function PainelPage({ searchParams }: PageProps<"/agenda">) {
  await connection(); // "hoje" depende do relógio: renderiza a cada pedido
  const { d, appt } = await searchParams;
  const openId = typeof appt === "string" ? appt : undefined;
  const today = todayStr();
  const date = typeof d === "string" && isDateStr(d) ? d : today;
  const me = await requireTenant();
  const { tenantId, userId, userName } = me;
  await concludePastOnOpen(tenantId);
  // Com 2+ profissionais: filtro "Todas / por profissional"; profissional vê só a própria agenda
  const scope = await loadAgendaScope(me);
  const clientScopeId = await clientScopeOf(me);
  const seeMoney = canSeeMoney(me.role);
  const [rows, facts] = await Promise.all([
    withTenant(tenantId, (tx) => listDay(tx, dayRange(date), scope.filterId)),
    date === today ? loadMascotFacts(tenantId, new Date(), seeMoney) : undefined,
  ]);
  // Ganhos do dia: dona (salão) e profissional (os dela); a gerente não recebe os valores
  const dayMoney = canSeeDayMoney(me.role);
  // A profissional soma os dela; a dona não soma os de quem aluga (D1)
  const moneyRows = me.role === "professional" ? rows : ownerMoneyRows(rows);
  const label = formatDayTitle(date);
  // Celular não carrega as caixas do desktop (nem consulta o banco para elas)
  const desk = userAgent({ headers: await headers() }).device.type !== "mobile";
  // Profissional (D5): caixas do desktop só com a agenda dela e sem os números do salão; gerente: sem os números
  const professionalId = ownAgendaId(me);
  // Gaveta dos próximos: só no celular, para o dia aberto (hoje ou outro) e o dia seguinte; o desktop já tem a caixa DeskNext.
  // Com 2+ profissionais: chips "Todas" + uma por profissional, abrindo na do filtro do Painel
  // No Duet a aba laranja, na casca, traz os próximos de qualquer tela
  const drawer = !desk && !duetEnabled(userId)
    ? await withTenant(tenantId, (tx) => loadDrawer(tx, { rows, date, now: new Date(), scope, professionalId, seeMoney }))
    : null;
  const p = { tenantId, date, professionalId, seeMoney };
  // Com mais de 3 profissionais a agenda precisa da largura toda: a coluna lateral desce
  // Em vidro, os ganhos do dia ficam presos no topo do celular: sem caixas em volta, prendem na página inteira
  const vidro = glassEnabled(userId);
  const manyColumns = scope.choices.length > 3;

  return (
    <PageShell wide="screen" title={greeting(new Date(), userName)} subtitle={label.charAt(0).toUpperCase() + label.slice(1).replace("-feira", "")}>
      {date === today ? <PlatformNotices tenantId={tenantId} userId={userId} role={me.role} /> : null}
      {date === today && me.role === "owner" ? (
        <Suspense fallback={null}>
          <TeamSetupSlot actor={me} />
        </Suspense>
      ) : null}
      {date === today ? (
        <Suspense fallback={null}>
          <BirthdayBox tenantId={tenantId} today={today} />
        </Suspense>
      ) : null}

      {me.role === "reception" ? (
        <Link
          href="/meu-caixa"
          className="mb-3 inline-flex min-h-11 items-center justify-self-start rounded-full border border-[#0f8b8d] bg-[#e0f4f4] px-4 text-sm font-bold text-[#0b6b6d]"
        >
          Meu caixa
        </Link>
      ) : null}

      <div className={`${vidro ? "contents " : ""}md:mb-4 md:grid md:grid-cols-2 md:items-stretch md:gap-3 lg:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))] lg:gap-4`}>
        <div className={`${vidro ? "contents md:block " : ""}md:col-span-2 md:[&>div]:mb-0 lg:col-span-1`}>
          <DayHero
            name={userName?.trim().split(/\s+/)[0] || null}
            briefing={dayBriefing(rows, new Date(), date === today)}
            isToday={date === today}
            receivedCents={dayMoney ? receivedCents(moneyRows) : null}
            forecastCents={dayMoney ? forecastCents(moneyRows) : null}
            facts={facts}
          />
        </div>
        {desk && seeMoney ? (
          <div className="hidden md:contents">
            <Suspense fallback={[0, 1, 2].map((i) => <BoxSkeleton key={i} h="h-28" />)}>
              <DeskKpis {...p} />
            </Suspense>
          </div>
        ) : null}
      </div>

      <div className={`md:grid md:gap-4 ${manyColumns ? "" : "lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start"}`}>
        <div className="min-w-0 md:grid md:gap-4">
          {desk ? (
            <div className="hidden md:block">
              <Suspense fallback={<BoxSkeleton h="h-52" />}>
                <DeskNext {...p} />
              </Suspense>
            </div>
          ) : null}
          <div className="min-w-0">
            <ProfessionalFilter choices={scope.choices} active={scope.filterId} />
            {desk ? (
              <AgendaTabs
                day={<DaySchedule tenantId={tenantId} date={date} withStrip base="/agenda" actions={false} scope={scope} clientScopeId={clientScopeId} openId={openId} />}
                week={
                  <Suspense fallback={<BoxSkeleton h="h-48" />}>
                    <DeskWeek {...p} />
                  </Suspense>
                }
              />
            ) : (
              <DaySchedule tenantId={tenantId} date={date} withStrip base="/agenda" actions={false} scope={scope} clientScopeId={clientScopeId} openId={openId} />
            )}
          </div>
        </div>
        {desk ? (
          <aside
            aria-label="Resumo do estabelecimento"
            className={`hidden md:grid md:grid-cols-2 md:items-start md:gap-4 ${manyColumns ? "" : "lg:grid-cols-1"}`}
          >
            <Suspense
              fallback={
                <>
                  <BoxSkeleton h="h-80" />
                  <BoxSkeleton h="h-40" />
                  <BoxSkeleton h="h-40" />
                </>
              }
            >
              <DeskSide
                {...p}
                team={scope.choices.length ? scope.choices.map(({ id, color }) => ({ id, color })) : undefined}
                block={{ choices: scope.choices, defaultId: scope.filterId }}
              />
            </Suspense>
          </aside>
        ) : null}
      </div>
      {drawer ? (
        // key: trocar o filtro do Painel reabre a gaveta já na profissional escolhida
        <NextDrawer key={drawer.initial ?? "one"} data={drawer} isToday={date === today} />
      ) : null}
    </PageShell>
  );
}
