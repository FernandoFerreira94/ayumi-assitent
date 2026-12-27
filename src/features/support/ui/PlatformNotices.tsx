import { withTenant } from "@/db/client";
import { unreadTickets, waitingTicket } from "@/features/chamados/core";
import { glassEnabled } from "@/features/glass/flag";
import { FeedbackDialog } from "@/features/launch/FeedbackDialog";
import { needsFeedback } from "@/features/launch/feedback-core";
import { errCode, log } from "@/lib/log";
import type { Role } from "@/features/team/permissions";
import { liveNoticesFor } from "../core";
import type { PlatformNotice } from "../rules";
import { NoticeList } from "./AvisosPilha";

/**
 * Topo do Painel: chamado esperando resposta, avisos do dono (manutenção, novidade), "novidade no chamado" e o alerta de opinião
 * (só com a chave do Liquid Glass). Falha aqui nunca derruba o Painel: sem dados, não mostra nada.
 */
export async function PlatformNotices({ tenantId, userId, role }: { tenantId: string; userId: string; role: Role }) {
  let notices: PlatformNotice[] = [];
  let news: number | null = null;
  let waiting: { number: number; title: string } | null = null;
  let askFeedback = false;
  try {
    ({ notices, news, waiting, askFeedback } = await withTenant(tenantId, async (tx) => {
      const alert = await waitingTicket(tx, { userId, role });
      return {
        notices: await liveNoticesFor(tx, userId),
        // O alerta já leva ao chamado dele: a novidade a mostrar é a de outro
        news: (await unreadTickets(tx, { userId, role }, alert?.number)).latest,
        waiting: alert,
        askFeedback: glassEnabled(userId) && (await needsFeedback(tx, tenantId, userId)),
      };
    }));
  } catch (e) {
    log("warn", "platform_notices_failed", errCode(e));
  }
  const cards = notices.length || news || waiting;
  if (!cards && !askFeedback) return null;
  return (
    <>
      {cards ? (
        <NoticeList
          notices={notices.map(({ id, title, body, tone, liked }) => ({ id, title, body, tone, liked }))}
          news={news}
          waiting={waiting}
        />
      ) : null}
      {askFeedback ? <FeedbackDialog /> : null}
    </>
  );
}
