import "server-only";
// Peças reais dos comandos do dono para o webhook do número de suporte.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { notifyOwner } from "@/features/admin/notify-owner";
import { costOf, haikuModel } from "@/features/ai/haiku";
import { canGrantTrial, extendedEnd, setTrialEnd } from "@/features/billing/trial-grant";
import type { BolhaStore } from "@/features/bolha/types";
import type { BolhaDeps } from "@/features/bolha/handle";
import { MessagingRejectedError } from "@/features/messaging/port";
import { dbNoticeDeps } from "@/features/suporte-ia/notice-db";
import { logSupportRun } from "@/features/suporte-ia/store";
import { errCode, log } from "@/lib/log";
import { handleOwner, type Executed, type OwnerDeps } from "./handle";
import { interpretOwner, PROMPT_VERSION } from "./interpret";
import { findAccounts, findLeads, reserveGrant, upsertLead } from "./leads";
import { getOwner } from "./owner";
import { sameOwnerPhone } from "./owner-phone";
import { dbRequests, takePending, usedToday } from "./requests";

class Stop extends Error {
  constructor(readonly result: Extract<Executed, { status: "conflict" | "refused" }>) {
    super(result.status);
  }
}

/** Grava o pedido confirmado numa transação só: ou tudo, ou nada. */
export const execute: OwnerDeps["execute"] = async ({ requestId, order, tenantId, now }) => {
  try {
    return await getDb().transaction(async (tx) => {
      if (!(await takePending(tx, requestId, now))) return { status: "gone" as const };
      const lead = await upsertLead(tx, order.lead);
      if (lead === "conflict") throw new Stop({ status: "conflict" });
      let endsAt: Date | null = null;
      if (order.days !== null) {
        const days = order.days;
        if (tenantId) {
          const r = await setTrialEnd(tx, tenantId, (t) => extendedEnd(t.currentEnd, days, now), now);
          if (!r.ok) throw new Stop({ status: "refused", reason: r.reason });
          endsAt = r.endsAt;
          await tx.execute(sql`
            update platform_leads set tenant_id = ${tenantId}, grant_days = ${days}, granted_at = ${now.toISOString()},
              grant_applied_at = ${now.toISOString()}, updated_at = now() where id = ${lead.id}`);
        } else await reserveGrant(tx, lead.id, days, now);
      }
      await tx.execute(sql`
        insert into admin_audit_log (user_id, action, target)
        select owner_user_id, 'owner_wa_done', ${requestId} from platform_support_contact where owner_user_id is not null`);
      return { status: "ok" as const, leadId: lead.id, endsAt };
    });
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    await dbRequests.close(requestId, "canceled");
    return e.result;
  }
};

/** A reserva do aviso grava na conversa antes de enviar: o mesmo pedido não manda duas vezes. */
const welcome: OwnerDeps["welcome"] = async ({ requestId, phone, text }) => {
  const n = dbNoticeDeps();
  try {
    if (await n.optedOut(phone)) return "opt_out";
    if (!n.port) return "unknown";
    if (!(await n.claim({ id: `notice:boas_vindas_lead:${requestId}`, phone, text }, n.now()))) return "unknown";
    await n.port.sendText(phone, text);
    return "sent";
  } catch (e) {
    if (e instanceof MessagingRejectedError) return "rejected";
    log("error", "owner_welcome_failed", errCode(e));
    return "unknown";
  }
};

export function dbOwnerDeps(store: BolhaStore, globalCap: number): NonNullable<BolhaDeps["owner"]> {
  const model = haikuModel();
  return {
    matches: async (digits) => {
      const owner = await getOwner();
      return !!owner && sameOwnerPhone(digits, owner.phone);
    },
    run: (i) => {
      const now = () => new Date();
      const deps: OwnerDeps = {
        read: async (input) => {
          const started = Date.now();
          const { read, usage } = await interpretOwner(input, model);
          await logSupportRun({
            phone: i.phone,
            tenantId: null,
            output: read ? "reply" : "fallback",
            tools: ["comando_dono"],
            inputTokens: usage.input,
            outputTokens: usage.output,
            cacheReadTokens: usage.cacheRead,
            costMicros: costOf(usage),
            latencyMs: Date.now() - started,
            promptVersion: PROMPT_VERSION,
          }).catch((e: unknown) => log("error", "owner_run_log_failed", errCode(e)));
          return read;
        },
        overCap: async () => (await store.aiCountToday(null, now())) >= globalCap,
        requests: dbRequests,
        accounts: findAccounts,
        checkAccount: (tenantId, at) => canGrantTrial(getDb(), tenantId, at),
        usedToday,
        execute,
        welcome,
        markWelcomed: async (leadId) => {
          await getDb().execute(sql`update platform_leads set welcomed_at = now(), updated_at = now() where id = ${leadId}`);
        },
        findLeads,
        alert: async (text) => {
          await notifyOwner({ title: "Bubbly Admin", body: text, url: "/admin/suporte" }, { tags: "key", priority: "high" });
        },
        now,
      };
      return handleOwner(i, deps);
    },
  };
}
