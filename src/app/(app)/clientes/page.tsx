import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageTourGate } from "@/features/tour/PageTourGate";
import { EmptyState } from "@/components/feedback/EmptyState";
import { PageShell } from "@/components/ui/PageShell";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { giftTextResolver } from "@/features/clients/birthday-gift";
import { congratsText, formatBirthday } from "@/features/clients/birthday-text";
import { clientServeRows, clientStats, countClients, listDueReturns, searchClients, teamPros } from "@/features/clients/core";
import { ClientCount } from "@/features/clients/ClientCount";
import { BulkBar, BulkHeader, BulkProvider, SelectButton } from "@/features/clients/BulkSelect";
import { ClientFilters, ClientsDesk, ProFilter } from "@/features/clients/ClientsDesk";
import { whoServes, type ServeRow } from "@/features/clients/serves";
import {
  applyClientFilter,
  applyProFilter,
  CLIENT_FILTERS,
  daysSince,
  emptyClientsCopy,
  GONE_DAYS,
  isClientFilter,
  NEW_DAYS,
  parseProFilter,
  statsLine,
  type Stats,
} from "@/features/clients/filters";
import { DueReturns, type DueReturn } from "@/features/returns/DueReturns";
import { daysBetween } from "@/features/returns/rules";
import { addDays, formatShortDate, todayStr } from "@/lib/dates";
import { GoogleChanges } from "@/features/contacts/GoogleChanges";
import { ImportSheet } from "@/features/contacts/ImportSheet";
import { ContactsRequest } from "@/features/contacts/ContactsRequest";
import { shareOf } from "@/features/contacts/share";
import { NewClientSheet } from "@/features/clients/NewClientSheet";
import { ClientRow } from "@/features/clients/ClientRow";
import { ClientSearch } from "@/features/clients/ClientSearch";
import { groupByLetter } from "@/lib/groupByLetter";
import { phoneLabel } from "@/lib/phone";
import { canEditSalon } from "@/features/team/access";
import { requireTenant } from "@/lib/tenant";
import { scopeFor } from "@/features/clients/scope";
import { NewBookingButton } from "@/features/dashboard/NewBookingButton";
import { ownAgendaId } from "@/features/team/permissions";

export const metadata: Metadata = { title: "Clientes" };

export default async function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  await connection(); // filtros e "há N dias" dependem do relógio
  const { q: raw, f: rawFilter, p: rawPro, trazer, c: open, fixo, renovar } = await searchParams;
  const q = typeof raw === "string" ? raw : "";
  const filter = !q && isClientFilter(rawFilter) ? rawFilter : null;
  const now = new Date();
  const me = await requireTenant();
  const { tenantId } = me;
  const today = todayStr();
  // Pedido da dona (aviso ou sino): a folha só abre enquanto ele espera resposta
  const myPro = me.role === "professional" ? me.professionalId : null;
  const asked =
    trazer === "1" && myPro != null && (await withTenant(tenantId, (tx) => shareOf(tx, myPro))).status === "requested";
  const [{ name: salonName } = { name: "" }] = await getDb().select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId));
  const { all, total, due, statRows, giftFor, scoped, pros, serveRows } = await withTenant(tenantId, async (tx) => {
    // Profissional: só as clientes dela (dona e gerente: todas, as mesmas consultas de antes)
    const scopeId = await scopeFor(tx, me);
    // "Quem atende" é da dona e da gerente; salão de uma profissional só não ganha nada novo
    const pros = scopeId == null ? await teamPros(tx) : [];
    return {
      pros,
      serveRows: pros.length ? await clientServeRows(tx) : [],
      scoped: scopeId != null,
      giftFor: await giftTextResolver(tx, tenantId, today),
      // Achada fora do recorte pelo telefone completo só serve ao agendar: a lista não mostra
      all: (await searchClients(tx, q, scopeId)).filter((c) => !c.outsideScope),
      total: await countClients(tx, scopeId),
      // Números de cada cliente: os da profissional são só com ela
      statRows: await clientStats(tx, now, ownAgendaId(me)),
      // na busca, só a lista: "Para chamar" é para quem abre Clientes sem procurar ninguém
      due: q ? [] : await listDueReturns(tx, addDays(today, -30), addDays(today, 7), now, scopeId),
    };
  });
  const stats = new Map<string, Stats>(statRows.map((r) => [r.clientId, r]));
  const team = pros.length > 0;
  const proMap = new Map(pros.map((p) => [p.id, p]));
  const rowsByClient = new Map<string, ServeRow[]>();
  for (const r of serveRows) rowsByClient.set(r.clientId, [...(rowsByClient.get(r.clientId) ?? []), r]);
  const serves = new Map(
    team ? all.map((c) => [c.id, whoServes(rowsByClient.get(c.id) ?? [], c.createdByProfessionalId, proMap)]) : [],
  );
  // Busca ignora o filtro por profissional
  const pro = !q && team ? parseProFilter(rawPro, pros) : null;
  const byPro = pro ? applyProFilter(all, serves, pro) : all;
  const list = filter ? applyClientFilter(byPro, stats, filter, now) : byPro;
  const view = (c: (typeof all)[number]) => ({
    id: c.id,
    name: c.name,
    email: c.email,
    phone: phoneLabel(c.phoneE164),
    instagram: c.instagram,
    optedOut: !!c.optedOutAt,
    birthday: c.birthDay && c.birthMonth ? formatBirthday({ day: c.birthDay, month: c.birthMonth }) : null,
    // Parabéns só para quem tem aniversário e WhatsApp (sem número não há como mandar)
    congrats:
      c.birthDay && c.phoneE164 ? congratsText(c.name, salonName, giftFor(c.id) ?? undefined) : null,
    // Abrir o Parabéns autoriza o presente do ano (a ação só faz algo com a oferta ligada)
    giftOn: !!(c.birthDay && c.phoneE164 && giftFor(c.id)),
  });
  const summary = {
    total,
    gone: q ? 0 : applyClientFilter(all, stats, "sumidas", now).length,
    fresh: all.filter((c) => daysSince(c.createdAt, now) <= NEW_DAYS).length,
    due: due.length,
  };
  const dueItems: DueReturn[] = due.map((r) => ({
    appointmentId: r.appointmentId,
    clientId: r.clientId,
    name: r.name,
    phone: phoneLabel(r.phoneE164),
    service: r.service,
    dayLabel: formatShortDate(r.due!),
    lateDays: daysBetween(r.due!, today),
  }));

  return (
    <>
      <PageShell wide title="Clientes">
        {asked ? <ContactsRequest salonName={salonName} /> : null}
        <BulkProvider visibleIds={list.map((c) => c.id)}>
          <ClientsDesk
            clients={all.map(view)}
            summary={summary}
            // Avisos do horário fixo: /clientes?c={id}&fixo=1 e /clientes?c={id}&renovar={modelo}
            deepLink={
              typeof open === "string"
                ? { clientId: open, fixo: fixo === "1", renovar: typeof renovar === "string" ? renovar : undefined }
                : null
            }
          >
            <div className="flex items-start justify-between gap-3">
              <ClientCount total={total} shown={q || filter || pro || list.length < total ? list.length : null} />
              <SelectButton />
            </div>
            <BulkHeader />
            <div data-tour="cli-busca">
              <ClientSearch initial={q} />
            </div>
            <div data-tour="cli-trazer" className="grid grid-cols-2 gap-2 pb-3">
              <ImportSheet
                preselect={me.role !== "professional"}
                google={canEditSalon(me.role) || me.role === "professional"}
              />
              <NewClientSheet />
            </div>
            {/* Checa por trás da tela se contatos do Google mudaram; só na lista cheia, não na busca nem no filtro */}
            {q || filter || pro ? null : <GoogleChanges />}
            {q || !team ? null : <ProFilter pros={pros} active={pro} f={filter} />}
            {q ? null : <ClientFilters active={filter} pro={pro} />}
            {filter || pro ? null : <DueReturns items={dueItems} />}
            {list.length === 0 ? (
              filter ? (
                <EmptyState
                  icon="users"
                  title={`Nenhum cliente em "${CLIENT_FILTERS[filter]}"`}
                  description={
                    filter === "sumidas"
                      ? `Ninguém está há ${GONE_DAYS} dias ou mais sem vir. Ótimo sinal!`
                      : "Quando houver, elas aparecem aqui."
                  }
                />
              ) : pro ? (
                <EmptyState icon="users" title="Nenhum cliente aqui" description="Toque em Todas para ver a lista inteira." />
              ) : q ? (
                <EmptyState
                  icon="search"
                  title="Ninguém encontrada"
                  description="Confira o nome ou o telefone e tente de novo."
                />
              ) : (
                <EmptyState
                  icon="users"
                  title={emptyClientsCopy(scoped).title}
                  description={emptyClientsCopy(scoped).description}
                  action={emptyClientsCopy(scoped).book ? <NewBookingButton /> : undefined}
                />
              )
            ) : filter ? (
              <ul className="grid grid-cols-1 gap-2">
                {list.map((c) => (
                  <ClientRow key={c.id} client={view(c)} meta={statsLine(stats.get(c.id), now)} serves={serves.get(c.id)} />
                ))}
              </ul>
            ) : (
              // Como os Contatos do iPhone: uma seção por letra, com o rótulo fixo no topo enquanto rola
              <div className="grid grid-cols-1 gap-3">
                {groupByLetter(list.map((c) => ({ label: c.name, c }))).map((g) => (
                  // Com muitas clientes, o navegador só desenha as letras que estão perto da tela
                  <section
                    key={g.letter}
                    className="[contain-intrinsic-size:auto_480px] [content-visibility:auto]"
                    aria-labelledby={`letra-${g.letter === "#" ? "outros" : g.letter}`}
                  >
                    <h2
                      id={`letra-${g.letter === "#" ? "outros" : g.letter}`}
                      className="letra-pagina sticky top-[max(env(safe-area-inset-top),6px)] z-10 -mx-1 mb-1.5 rounded-full bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] px-3 py-1 text-sm font-bold text-primary-text backdrop-blur-md"
                    >
                      {g.letter}
                    </h2>
                    <ul className="grid grid-cols-1 gap-2">
                      {g.items.map(({ c }) => (
                        <ClientRow key={c.id} client={view(c)} meta={statsLine(stats.get(c.id), now)} serves={serves.get(c.id)} />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            <BulkBar />
          </ClientsDesk>
        </BulkProvider>
      </PageShell>
      <Suspense fallback={null}>
        <PageTourGate id="clientes" quiet={!!(q || rawFilter || rawPro || open || trazer)} />
      </Suspense>
    </>
  );
}
