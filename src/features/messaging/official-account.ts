import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { whatsappGupshupAccounts, whatsappMetaAccounts, whatsappMetaTemplates } from "@/db/schema";
import type { OfficialRules } from "./official-port";
import { MessagingTransientError } from "./port";
import { isSendable } from "./templates";
import { isWindowOpen, lastInboundAt } from "./window";

// Não importar provider.ts aqui: é ele que importa este arquivo.

/** Provedores que falam a Cloud API e seguem as regras de janela e modelo da Meta. */
export type OfficialProvider = "meta" | "gupshup";

export const isOfficial = (provider: string): provider is OfficialProvider => provider === "meta" || provider === "gupshup";

/** Onde fica a conta do salão. Os modelos ficam em `whatsapp_meta_templates` nos dois provedores. */
export const accountTable = (provider: OfficialProvider) => (provider === "gupshup" ? whatsappGupshupAccounts : whatsappMetaAccounts);

/** As regras do salão, lidas do banco. Falha do banco não é recusa da Meta: o envio volta para a fila. */
export function officialRules(tenantId: string): OfficialRules {
  return {
    windowOpen: async (to) => {
      try {
        return isWindowOpen(await withTenant(tenantId, (tx) => lastInboundAt(tx, tenantId, to)), new Date());
      } catch {
        throw new MessagingTransientError("window_lookup", true);
      }
    },
    templateReady: async (kind) => {
      try {
        const [row] = await withTenant(tenantId, (tx) =>
          tx
            .select({ status: whatsappMetaTemplates.status, category: whatsappMetaTemplates.category })
            .from(whatsappMetaTemplates)
            .where(and(eq(whatsappMetaTemplates.tenantId, tenantId), eq(whatsappMetaTemplates.key, kind))),
        );
        return isSendable(kind, row);
      } catch {
        throw new MessagingTransientError("template_lookup", true);
      }
    },
  };
}
