import { googleStaticMap, studioMapImage } from "@/features/salon/map-image";
import { readMapToken } from "@/features/salon/map-link";
import { studioMapInfo } from "@/features/salon/map-page";
import { errInfo, log } from "@/lib/log";

const HEADERS = { "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex, nofollow" };

/** Imagem da prévia do link {mapa} (og:image da página /mapa/<token>): mapa do Google, ou o cartão sem a chave. */
export async function GET(_req: Request, ctx: RouteContext<"/mapa/[token]/imagem">) {
  const { token } = await ctx.params;
  const tenantId = readMapToken(token);
  if (!tenantId) return new Response("Not found", { status: 404, headers: HEADERS });
  try {
    const info = await studioMapInfo(tenantId);
    if (!info) return new Response("Not found", { status: 404, headers: HEADERS });
    const map = await googleStaticMap(info.address);
    if (map) return new Response(new Uint8Array(map), { headers: { ...HEADERS, "Content-Type": "image/png" } });
    return await studioMapImage(info, HEADERS);
  } catch (e) {
    log("error", "studio_map_image_failed", errInfo(e));
    return new Response("Erro", { status: 500, headers: HEADERS });
  }
}
