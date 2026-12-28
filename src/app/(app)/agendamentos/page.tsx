import type { Metadata } from "next";
import { connection } from "next/server";
import { EmptyState } from "@/components/feedback/EmptyState";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { listAhead, MAX_ROWS, professionalAppointments } from "@/features/appointments/agendamentos";
import { DepositAgenda, type AgendaItem } from "@/features/appointments/DepositAgenda";
import { isGroup, isPeriod, isProParam, rangeFilter, type ProOption } from "@/features/appointments/deposit-list";
import { paymentView } from "@/features/appointments/payment";
import { rangeLabel } from "@/features/management/period";
import { todayStr } from "@/lib/dates";
import { phoneLabel } from "@/lib/phone";
import { canSeeMoney } from "@/features/team/access";
import { listProfessionals } from "@/features/team/core";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Agendamentos" };

/**
 * Lista dos próximos agendamentos com o sinal de cada um (só visão; ações em folha). `?periodo=` e `?sinal=`.
 * `?profissional=&de=&ate=` ("Ver atendimentos" da Gestão): só os dela no intervalo, passado incluído. A profissional
 * não abre esta tela (`requireTenantFor`); id de outro salão ou inválido cai na lista normal. A gerente vê a lista
 * sem R$: a soma dos concluídos do intervalo seria o "Recebido" que a Gestão esconde dela.
 * Com 2 ou mais profissionais ativas a lista separa por elas; `?quem=` guarda a escolhida.
 */
export default async function AgendamentosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { tenantId, role } = await requireTenantFor("/agendamentos");
  const sp = await searchParams;
  const filter = rangeFilter(sp);
  const one = filter ? await withTenant(tenantId, (tx) => professionalAppointments(tx, tenantId, filter)) : null;
  const rows = one ? one.rows : await withTenant(tenantId, (tx) => listAhead(tx, new Date()));
  const active = one ? [] : (await withTenant(tenantId, (tx) => listProfessionals(tx))).filter((p) => p.active);
  const pros: ProOption[] = active.length > 1 ? active.map(({ id, name, color }) => ({ id, name, color })) : [];

  const items: AgendaItem[] = rows.map((r) => ({
    id: r.id,
    startsAt: r.startsAt,
    minutes: Math.round((r.endsAt.getTime() - r.startsAt.getTime()) / 60_000),
    clientId: r.clientId,
    clientName: r.clientName,
    clientPhone: phoneLabel(r.clientPhone),
    clientOptedOut: r.clientOptedOut,
    serviceId: r.serviceId,
    serviceName: r.serviceName,
    priceCents: r.priceCents,
    status: r.status,
    cancelAskedAt: r.cancelAskedAt,
    professionalId: r.professionalId,
    payment: paymentView(r),
  }));

  return (
    <PageShell
      back
      wide
      title={one ? `Atendimentos de ${one.name}` : "Agendamentos"}
      subtitle={one && filter ? rangeLabel(filter.from, filter.to, todayStr()) : "Quem pagou o sinal"}
    >
      {items.length === 0 ? (
        <EmptyState
          icon="calendar"
          title={one ? "Nenhum atendimento nesse período" : "Nenhum agendamento pela frente"}
          description={
            one
              ? "Volte à Gestão e escolha outro período."
              : "Quando você agendar, o cliente aparece aqui com o sinal: pago, pedido ou sem sinal."
          }
        />
      ) : (
        <>
          {one?.truncated ? (
            <p role="status" className="mb-3 rounded-2xl bg-soft px-4 py-2.5 text-sm font-semibold text-muted">
              Mostrando os primeiros {MAX_ROWS} atendimentos do período. Escolha um período menor para ver o restante.
            </p>
          ) : null}
          <DepositAgenda
            items={items}
            initialPeriod={isPeriod(sp.periodo) ? sp.periodo : "semana"}
            initialGroup={isGroup(sp.sinal) ? sp.sinal : null}
            fixedRange={Boolean(one)}
            hideMoney={Boolean(one) && !canSeeMoney(role)}
            pros={pros}
            initialPro={isProParam(sp.quem, pros) ? sp.quem : null}
          />
        </>
      )}
    </PageShell>
  );
}
