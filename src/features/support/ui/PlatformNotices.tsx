import Link from "next/link";
import { withTenant } from "@/db/client";
import { unreadTickets } from "@/features/chamados/core";
import { glassEnabled } from "@/features/glass/flag";
import { FeedbackDialog } from "@/features/launch/FeedbackDialog";
import { needsFeedback } from "@/features/launch/feedback-core";
import { errCode, log } from "@/lib/log";
import type { Role } from "@/features/team/permissions";
import { liveNoticesFor } from "../core";
import type { PlatformNotice } from "../rules";
import { NoticeCard } from "./NoticeCard";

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
        <div className="mb-4 grid gap-2">
          {news ? (
            <Link href={`/ajustes/suporte?chamado=${news}`} className="glass flex min-h-14 items-center gap-3 rounded-2xl px-4 py-3">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-primary" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold leading-tight">Novidade no chamado #{news}</span>
                <span className="block text-sm font-semibold text-muted">Toque para ler.</span>
              </span>
            </Link>
          ) : null}
          {notices.map((n) => (
            <NoticeCard key={n.id} id={n.id} title={n.title} body={n.body} tone={n.tone} />
          ))}
        </div>
      ) : null}
      {askFeedback ? <FeedbackDialog /> : null}
    </>
  );
}
