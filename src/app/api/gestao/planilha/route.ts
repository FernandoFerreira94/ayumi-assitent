import { connection } from "next/server";
import { exportFilename, toCsv } from "@/features/management/csv";
import { loadManagement } from "@/features/management/load";
import { resolvePeriod } from "@/features/management/period";
import { todayStr } from "@/lib/dates";
import { findMembership } from "@/lib/tenant";

const forbidden = () => new Response("FORBIDDEN", { status: 403, headers: { "Cache-Control": "private, no-store" } });

/**
 * Exportar › Planilha da Gestão: CSV do período `?p=` (como a página) e, com `?profissional=<id>`, só a linha dela.
 * Só a dona com a comissão ligada (`view.seeMoney`): gerente, profissional e dona sem comissão recebem 403.
 */
export async function GET(req: Request) {
  await connection(); // o mês padrão depende de hoje
  const me = await findMembership();
  if (!me) return new Response(null, { status: 401 });
  const params = new URL(req.url).searchParams;
  const period = resolvePeriod(params.get("p") ?? undefined, todayStr());
  const view = await loadManagement(me, period.range, period.label).catch((e: unknown) => {
    if (e instanceof Error && e.message === "FORBIDDEN") return null;
    throw e;
  });
  if (!view?.seeMoney) return forbidden();
  return new Response(toCsv(view, params.get("profissional") ?? undefined), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFilename(view.period)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
