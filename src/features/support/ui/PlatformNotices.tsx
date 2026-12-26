import { withTenant } from "@/db/client";
import { unreadTickets } from "@/features/chamados/core";
import { glassEnabled } from "@/features/glass/flag";
import { FeedbackDialog } from "@/features/launch/FeedbackDialog";
import { needsFeedback } from "@/features/launch/feedback-core";
import { errCode, log } from "@/lib/log";
import type { Role } from "@/features/team/permissions";
import { liveNoticesFor } from "../core";
import type { PlatformNotice } from "../rules";
import { NoticeList } from "./AvisosPilha";

/**
 * Topo do Painel: avisos do dono (manutenção, novidade), "novidade no chamado" e o alerta de opinião
 * (só com a chave do Liquid Glass). Falha aqui nunca derruba o Painel: sem dados, não mostra nada.
 */
export async function PlatformNotices({ tenantId, userId, role }: { tenantId: string; userId: string; role: Role }) {
  let notices: PlatformNotice[] = [];
  let news: number | null = null;
  let askFeedback = false;
  try {
    ({ notices, news, askFeedback } = await withTenant(tenantId, async (tx) => ({
      notices: await liveNoticesFor(tx, userId),
      news: (await unreadTickets(tx, { userId, role })).latest,
      askFeedback: glassEnabled(userId) && (await needsFeedback(tx, tenantId, userId)),
    })));
  } catch (e) {
    log("warn", "platform_notices_failed", errCode(e));
  }
  if (!notices.length && !news && !askFeedback) return null;
  return (
    <>
      {notices.length || news ? (
        <NoticeList notices={notices.map(({ id, title, body, tone, liked }) => ({ id, title, body, tone, liked }))} news={news} />
      ) : null}
      {askFeedback ? <FeedbackDialog /> : null}
    </>
  );
}
