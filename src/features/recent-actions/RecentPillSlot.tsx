import { unstable_rethrow } from "next/navigation";
import { withTenant } from "@/db/client";
import { errCode, log } from "@/lib/log";
import { isTenantReadOnly, requireTenant } from "@/lib/tenant";
import { RecentPill } from "./RecentPill";
import { loadRecentActions } from "./store";

/** A ação mais nova de quem está logado. null = sem pílula, inclusive quando a consulta falha. */
async function loadPillAction() {
  let tenantId: string | undefined;
  try {
    const me = await requireTenant();
    tenantId = me.tenantId;
    // Conta só para consulta não desfaz nada: sem pílula
    if (await isTenantReadOnly(me.tenantId)) return null;
    const [last] = await withTenant(me.tenantId, (tx) => loadRecentActions(tx, me, new Date(), 1));
    if (!last) return null;
    const { id, at, title, appointment } = last;
    return { id, at, title, clientName: appointment?.clientName ?? null };
  } catch (e) {
    unstable_rethrow(e); // o redirecionamento de quem perdeu o acesso continua valendo
    log("error", "recent_pill_failed", { tenantId, ...errCode(e) });
    return null;
  }
}

/** Carrega a pílula "Últimas ações". Roda em toda tela com topo: se falhar, a tela segue sem ela. */
export async function RecentPillSlot() {
  const action = await loadPillAction();
  return action ? <RecentPill action={action} readOnly={false} /> : null;
}
