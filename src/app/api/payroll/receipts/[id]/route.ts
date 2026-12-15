import { receiptFile } from "@/features/payroll/receipts";
import { findMembership } from "@/lib/tenant";
import { errCode, log } from "@/lib/log";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * Comprovante de um pagamento da equipe. A dona lê qualquer um do salão; a profissional só o da linha dela. Todo o
 * resto (id inexistente, de outra pessoa, de outro salão, gerente) é o mesmo 404: não diz se o comprovante existe.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/payroll/receipts/[id]">) {
  const { id } = await ctx.params;
  const me = await findMembership();
  if (!me) return new Response(null, { status: 401 });
  if (!UUID.test(id)) return notFound();
  const file = await receiptFile(me, id).catch((e) => {
    log("warn", "payroll_receipt_read_failed", errCode(e));
    return null;
  });
  if (!file) return notFound();
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
