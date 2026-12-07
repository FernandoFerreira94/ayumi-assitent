import "server-only";
import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { payrollLines, payrollReceipts } from "@/db/schema";
import type { Actor } from "@/features/team/permissions";
import { closingScope } from "./queries";
import { sniffImage } from "./receipt";

/** Imagem do comprovante, se `me` pode ver (dona: qualquer do salão; profissional: só a linha dela). Senão null. */
export async function receiptFile(
  me: Actor & { tenantId: string },
  id: string,
): Promise<{ mime: string; data: Buffer } | null> {
  const scope = closingScope(me);
  if (!scope) return null;
  const [r] = await withTenant(me.tenantId, (tx) =>
    tx
      .select({ mime: payrollReceipts.mime, data: payrollReceipts.bytes })
      .from(payrollReceipts)
      .innerJoin(payrollLines, eq(payrollLines.id, payrollReceipts.lineId))
      .where(
        scope.professionalId
          ? and(eq(payrollReceipts.id, id), eq(payrollLines.professionalId, scope.professionalId))
          : eq(payrollReceipts.id, id),
      ),
  );
  // Confere de novo na saída: o que vai ao navegador é imagem de verdade, nunca o que o banco disser
  return r && sniffImage(r.data) === r.mime ? r : null;
}
