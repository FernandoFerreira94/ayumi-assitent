import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";

/** Nome e endereço do estúdio para a página/prévia do mapa; null sem estúdio ou sem endereço. */
export async function studioMapInfo(tenantId: string): Promise<{ name: string; address: string } | null> {
  // tenants não tem FORCE RLS (igual ao convite .ics)
  const [t] = await getDb()
    .select({ name: tenants.name, address: tenants.address })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  const address = t?.address?.trim();
  return t && address ? { name: t.name.trim(), address } : null;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * HTML da página do mapa. Quem gera a prévia no WhatsApp lê só as tags og:* (não roda script), então vê o mapa
 * e o nome do estúdio (sem descrição: o endereço já está na mensagem); quem toca no link é levado ao Google Maps pelo script, com o botão de reserva.
 */
export function mapPageHtml(info: { name: string; address: string }, mapsHref: string, imageUrl: string): string {
  const title = esc(info.name || "Como chegar");
  const address = esc(info.address);
  const href = esc(mapsHref);
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} · Como chegar</title>
<meta property="og:type" content="website">
<meta property="og:title" content="${title} · Como chegar">
<meta property="og:image" content="${esc(imageUrl)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<noscript><meta http-equiv="refresh" content="0; url=${href}"></noscript>
<style>
  body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#f5f1ff;color:#2a1f5c;
    font-family:system-ui,-apple-system,"Segoe UI",sans-serif;padding:16px;box-sizing:border-box;text-align:center}
  h1{font-size:22px;margin:0 0 8px} p{margin:0 0 24px;font-size:16px;line-height:1.4;color:#5b5480}
  a{display:inline-block;background:#6d4aff;color:#fff;text-decoration:none;font-weight:600;padding:14px 24px;border-radius:999px}
</style>
</head>
<body>
<main>
<h1>${title}</h1>
<p>${address}</p>
<a href="${href}">Abrir no mapa</a>
</main>
<script>location.replace(${JSON.stringify(mapsHref).replace(/</g, "\\u003c")})</script>
</body>
</html>`;
}
