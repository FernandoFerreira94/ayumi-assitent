import { Suspense } from "react";
import { withTenant } from "@/db/client";
import { loadAgendaChangeAvisos } from "@/features/appointment-history/bell";
import { shareOf } from "@/features/contacts/share";
import { listUnread } from "@/features/messaging/store";
import { pendingAsks } from "@/features/holidays/core";
import { birthdayFailAvisos, buildAvisos, holidayAvisos, joinedAvisos, messageAvisos, noReplyAvisos, publicBookingAvisos, shareAvisos, waitlistAvisos } from "@/features/notifications/core";
import { SinoDaPagina } from "@/features/duet/DaPagina";
import { duetEnabled } from "@/features/duet/flag";
import { NotificationsSheet } from "@/features/notifications/NotificationsSheet";
import { listRecentPublicBookings } from "@/features/public-booking/bell";
import { listFailedBirthdays } from "@/features/clients/birthday-run";
import { listNoReplies } from "@/features/reminders/no-reply";
import { matchWaitlist } from "@/features/waitlist/match";
import { loadOpeningOffers } from "@/features/waitlist/offers-state";
import { whatsappState } from "@/features/shell/status";
import { requireTenant } from "@/lib/tenant";
import { scopeFor } from "@/features/clients/scope";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { listRecentJoins } from "@/features/team/invite-joined";

/** O sino roda a cada render: olha só a próxima semana (o worker cobre os 14 dias). */
const BELL_HORIZON_DAYS = 7;

/**
 * O sino só fala da resposta da cliente: confirmou, quer cancelar, quer remarcar ou não respondeu (pedido da
 * dona), do horário que abriu para quem está na lista de espera e de quem marcou sozinha pelo link. A outra exceção é o WhatsApp desconectado, porque
 * sem ele nenhum aviso sai. Quem atende também vê o que mudaram na agenda dela. O resto fica em Pendências.
 */
async function BellWithAvisos() {
  const me = await requireTenant();
  const { tenantId } = me;
  const now = new Date();
  const myPro = me.role === "professional" ? me.professionalId : null;
  const publicRows = withTenant(tenantId, (tx) => listRecentPublicBookings(tx, now, BELL_HORIZON_DAYS, ownAgendaId(me)));
  const [whatsapp, unread, noReply, birthdayFails, openings, linkBookings, share, joins, agendaChanges, holidayAsks] = await Promise.all([
    whatsappState(tenantId),
    // Profissional: sÃ³ as conversas das clientes dela
    withTenant(tenantId, async (tx) => listUnread(tx, await scopeFor(tx, me))),
    // Profissional: sÃ³ os atendimentos dela; dona e gerente, o salÃ£o todo
    withTenant(tenantId, (tx) => listNoReplies(tx, now, ownAgendaId(me))),
    withTenant(tenantId, (tx) => listFailedBirthdays(tx, now)),
    withTenant(tenantId, async (tx) => {
      const found = await matchWaitlist(tx, now, BELL_HORIZON_DAYS);
      return { found, offers: await loadOpeningOffers(tx, found) };
    }),
    publicRows,
    // Só a profissional: a dona pediu os clientes dela
    myPro ? withTenant(tenantId, async (tx) => (await shareOf(tx, myPro)).status) : ("none" as const),
    // Só quem cuida da equipe: quem entrou nas últimas 72 h
    canAs(me, "team.manage") ? withTenant(tenantId, (tx) => listRecentJoins(tx, now)) : [],
    // O que mudou na agenda de quem está olhando, feito por outra pessoa
    publicRows.then((rows) => loadAgendaChangeAvisos(me, now, new Set(rows.map((r) => r.id)))),
    // Só quem decide pelo estabelecimento responde o aviso de feriado
    canAs(me, "salon.settings") ? withTenant(tenantId, (tx) => pendingAsks(tx, now)) : [],
  ]);
  const avisos = [...shareAvisos(share), ...joinedAvisos(joins, now), ...messageAvisos(unread), ...noReplyAvisos(noReply), ...birthdayFailAvisos(birthdayFails), ...agendaChanges, ...waitlistAvisos(openings.found, openings.offers, now), ...publicBookingAvisos(linkBookings), ...holidayAvisos(holidayAsks), ...buildAvisos({ whatsapp, google: true })];
  return duetEnabled(me.userId) ? <SinoDaPagina avisos={avisos} em={now.getTime()} /> : <NotificationsSheet avisos={avisos} />;
}

export function NotificationBell() {
  return (
    <Suspense fallback={<NotificationsSheet avisos={[]} />}>
      <BellWithAvisos />
    </Suspense>
  );
}
