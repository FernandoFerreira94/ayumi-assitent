import { connection } from "next/server";
import { mapsUrl } from "@/features/salon/address";
import { readMapToken } from "@/features/salon/map-link";
import { mapPageHtml, studioMapInfo } from "@/features/salon/map-page";
import { errInfo, log } from "@/lib/log";

const HEADERS = { "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex, nofollow" };

/**
 * Link {mapa} da mensagem: prévia com o nome e o endereço do estúdio e, ao tocar, o Google Maps.
 * Token inválido ou estúdio sem endereço: 404 igual para todos.
 */
export async function GET(req: Request, ctx: RouteContext<"/mapa/[token]">) {
  await connection();
  const { token } = await ctx.params;
  const notFound = () => new Response("Not found", { status: 404, headers: HEADERS });
  const tenantId = readMapToken(token);
  if (!tenantId) return notFound();
  try {
    const info = await studioMapInfo(tenantId);
    if (!info) return notFound();
    const base = process.env.BETTER_AUTH_URL?.replace(/\/$/, "") || new URL(req.url).origin;
    const html = mapPageHtml(info, mapsUrl(info.address), `${base}/mapa/${token}/imagem`);
    return new Response(html, { headers: { ...HEADERS, "Content-Type": "text/html; charset=utf-8" } });
  } catch (e) {
    log("error", "studio_map_failed", errInfo(e));
    return new Response("Erro", { status: 500, headers: HEADERS });
  }
}
