import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { pushSubscriptions } from "@/db/schema";
import { saveSubscription } from "./core";
import type { PushSub } from "./port";

/**
 * Liga o aviso deste aparelho para o estúdio de quem está logado. Se o aparelho ainda estava inscrito em outro
 * estúdio (outra conta usou o mesmo celular), a inscrição antiga sai antes: senão o estúdio antigo seguiria
 * mandando avisos (com nome e texto de cliente) para cá, e a RLS recusaria gravar a nova.
 * O apagar roda como dono do banco porque a RLS esconde a linha do outro estúdio; vale só para este endpoint,
 * que é segredo do navegador/aparelho (quem o envia está com o aparelho na mão).
 */
export async function saveDeviceSubscription(tenantId: string, userId: string, sub: PushSub): Promise<void> {
  await getDb()
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, sub.endpoint), ne(pushSubscriptions.tenantId, tenantId)));
  await withTenant(tenantId, (tx) => saveSubscription(tx, tenantId, userId, sub));
}
