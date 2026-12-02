import { connection } from "next/server";
import { feedIcs, markCalendarFetched, professionalByTokenHash } from "@/features/calendar-feed/server";
import { hashToken, isTokenShape } from "@/features/calendar-feed/token";
import { errInfo, log } from "@/lib/log";

const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

/** Link assinado do Calendário do iPhone (webcal). Token inválido, trocado ou desligado: 404 igual para todos. */
export async function GET(_req: Request, ctx: RouteContext<"/api/calendar/[token]">) {
  await connection();
  const { token: raw } = await ctx.params;
  const token = raw.replace(/\.ics$/, "");
  const notFound = () => new Response("Not found", { status: 404, headers: PRIVATE });
  if (!isTokenShape(token)) return notFound();
  try {
    const owner = await professionalByTokenHash(hashToken(token));
    if (!owner) return notFound();
    const [body] = await Promise.all([
      feedIcs(owner),
      markCalendarFetched(owner.id).catch((e) => log("warn", "calendar_fetch_mark_failed", errInfo(e))),
    ]);
    return new Response(body, {
      headers: {
        ...PRIVATE,
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="bubbly.ics"',
      },
    });
  } catch (e) {
    // Sem o token no log: quem tem o link vê a agenda
    log("error", "calendar_feed_failed", errInfo(e));
    return new Response("Erro", { status: 500, headers: PRIVATE });
  }
}
