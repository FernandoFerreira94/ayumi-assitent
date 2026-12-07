import { connection } from "next/server";
import { saveProfile } from "@/features/clients/profile-link";
import { messageFor } from "@/lib/errors";

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

/** Grava nome e aniversário pelo link público (o token é a credencial; freio de 10 tentativas por IP por hora). */
export async function POST(req: Request, ctx: RouteContext<"/api/c/[token]">) {
  await connection();
  const { token } = await ctx.params;
  const body = await req.json().catch(() => null);
  // Railway põe o IP real no primeiro item do x-forwarded-for
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
  const r = await saveProfile(token, { name: String(body?.name ?? ""), birthday: String(body?.birthday ?? "") }, ip);
  if (r.ok) return Response.json({ ok: true }, { headers: HEADERS });
  const status = r.code === "LINK_RATE_LIMITED" ? 429 : r.code === "NOT_FOUND" ? 404 : r.code === "VALIDATION" ? 422 : r.code === "EXPIRED" ? 410 : 500;
  return Response.json({ ok: false, code: r.code, field: r.field, message: messageFor(r.code) }, { status, headers: HEADERS });
}
