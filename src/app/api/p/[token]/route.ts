import { connection } from "next/server";
import { mpEnabled } from "@/features/payments/accounts";
import { MpApiError } from "@/features/payments/gateway";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { parsePayRequest, payByLink, payStatusDetail } from "@/features/payments/pay-page";
import { rejectReason } from "@/features/payments/reject-reason";
import { errCode } from "@/lib/log";

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

// Freio simples por link (por instância): a página faz no máximo algumas tentativas por minuto
const hits = new Map<string, number[]>();
function tooMany(key: string, max: number, now = Date.now()) {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5_000) hits.clear();
  return recent.length > max;
}

/** Situação do sinal, para a página saber quando o Pix caiu (sem dado pessoal). */
export async function GET(_req: Request, ctx: RouteContext<"/api/p/[token]">) {
  await connection();
  const { token } = await ctx.params;
  if (!mpEnabled()) return Response.json({ state: null }, { status: 404, headers: HEADERS });
  if (tooMany(`g:${token}`, 40)) return Response.json({ state: null }, { status: 429, headers: HEADERS });
  try {
    const r = await payStatusDetail(token, createMercadoPago());
    return Response.json(r ?? { state: null }, { status: r ? 200 : 404, headers: HEADERS });
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "pay_status_failed", ...errCode(e) }));
    return Response.json({ state: null }, { status: 500, headers: HEADERS });
  }
}

/** Gera o Pix ou paga com o cartão (token do Brick). O valor vem sempre da cobrança, nunca do navegador. */
export async function POST(req: Request, ctx: RouteContext<"/api/p/[token]">) {
  await connection();
  const { token } = await ctx.params;
  if (!mpEnabled()) return Response.json({ ok: false, code: "CLOSED" }, { status: 404, headers: HEADERS });
  if (tooMany(`p:${token}`, 8)) return Response.json({ ok: false, code: "RATE" }, { status: 429, headers: HEADERS });
  const body = parsePayRequest(await req.json().catch(() => null));
  if (!body) return Response.json({ ok: false, code: "INVALID" }, { status: 400, headers: HEADERS });
  try {
    const r = await payByLink(token, body, createMercadoPago());
    const status = r.ok ? 200 : r.code === "NOT_FOUND" ? 404 : r.code === "PROVIDER" ? 502 : 422;
    return Response.json(r, { status, headers: HEADERS });
  } catch (e) {
    const detail = e instanceof MpApiError ? e.detail : undefined;
    console.error(JSON.stringify({ level: "error", msg: "pay_by_link_failed", ...errCode(e), detail }));
    // Mercado Pago recusou o pedido (dado inválido, cartão etc.) ou caiu
    const code = body.method === "cartao" && e instanceof MpApiError && e.status < 500 ? "CARD_REJECTED" : "PROVIDER";
    return Response.json(
      { ok: false, code, ...(code === "CARD_REJECTED" ? { reason: rejectReason(detail) } : {}) },
      { status: code === "PROVIDER" ? 502 : 422, headers: HEADERS },
    );
  }
}
