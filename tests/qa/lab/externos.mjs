// Serviços externos falsos do laboratório de QA: Evolution (WhatsApp), Mercado Pago, Resend e IA.
import { createServer } from "node:http";
import { createHmac, randomUUID, randomBytes } from "node:crypto";

const PORT = Number(process.env.QA_PORT ?? 4010);
const APP = process.env.QA_APP ?? "http://localhost:3200";
const inst = new Map(); // nome -> { number, state, webhook }
const msgs = []; // { at, from, to, text, kind, id, via }
const emails = [];
const mp = new Map(); // id -> objeto (order, preapproval, payment)
const calls = []; // chamadas ao MP e à IA, para o relatório
const iaQueue = [];

const digits = (s) => String(s ?? "").replace(/\D/g, "");
const byNumber = (n) => [...inst.entries()].find(([, v]) => v.number === digits(n) && v.state === "open");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function webhook(name, payload) {
  const i = inst.get(name);
  if (!i?.webhook) return { status: 0 };
  const res = await fetch(i.webhook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instance: name, ...payload }) }).catch((e) => ({ status: -1, text: async () => String(e) }));
  return { status: res.status, body: await res.text() };
}

const upsert = (name, { peer, text, fromMe, id, audio }) =>
  webhook(name, {
    event: "messages.upsert",
    data: { key: { id, fromMe, remoteJid: `${digits(peer)}@s.whatsapp.net` }, message: audio ? { audioMessage: { mimetype: "audio/ogg" } } : { conversation: text } },
  });

/** Uma mensagem sai de um número para outro; quem tiver instância conectada no destino recebe pelo webhook. */
async function deliver(from, to, text, { via = "api", audio = false, id = "QA" + randomBytes(8).toString("hex").toUpperCase() } = {}) {
  const m = { at: new Date().toISOString(), from: digits(from), to: digits(to), text, id, via };
  msgs.push(m);
  const dest = byNumber(to);
  if (dest) m.webhook = await upsert(dest[0], { peer: from, text, fromMe: false, id, audio });
  return m;
}

function mpSign(dataId, secret) {
  const ts = Math.floor(Date.now() / 1000);
  const reqId = randomUUID();
  const v1 = createHmac("sha256", secret).update(`id:${dataId.toLowerCase()};request-id:${reqId};ts:${ts};`).digest("hex");
  return { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": reqId };
}

const order = (body) => {
  const id = "ORD01" + randomBytes(10).toString("hex").toUpperCase();
  const pay = body.transactions.payments[0];
  const pix = pay.payment_method.id === "pix";
  const o = {
    id, kind: "order", status: "action_required", status_detail: "waiting_transfer",
    total_amount: body.total_amount, external_reference: body.external_reference, country_code: "BRA", currency_id: "BRL",
    transactions: { payments: [{ amount: pay.amount, payment_method: { ...pay.payment_method, ...(pix ? { qr_code: "00020126QA-PIX-FALSO-" + id, qr_code_base64: "" } : {}) } }] },
  };
  if (!pix) Object.assign(o, { status: "processed", status_detail: "accredited", total_paid_amount: body.total_amount });
  mp.set(id, o);
  return o;
};

async function route(method, url, body) {
  const p = url.pathname;
  const q = url.searchParams;
  let m;
  // ---- controle
  if (p === "/qa/msgs") return msgs.filter((x) => !q.get("phone") || x.to === digits(q.get("phone")) || x.from === digits(q.get("phone")));
  if (p === "/qa/emails") return emails.filter((x) => !q.get("to") || x.to.includes(q.get("to")));
  if (p === "/qa/calls") return calls;
  if (p === "/qa/inst") return Object.fromEntries(inst);
  if (p === "/qa/mp" && method === "GET") return [...mp.values()];
  if (p === "/qa/escrever") {
    // do celular de quem tem o número `de`: se ele for uma instância, o app vê como mensagem "fromMe"
    const own = byNumber(body.de);
    const id = "QA" + randomBytes(8).toString("hex").toUpperCase();
    if (own) await upsert(own[0], { peer: body.para, text: body.texto, fromMe: true, id, audio: body.audio });
    return deliver(body.de, body.para, body.texto, { via: "celular", audio: body.audio, id });
  }
  if (p === "/qa/estado") return Object.assign(inst.get(body.instance) ?? {}, { state: body.state });
  if (p === "/qa/tique") return webhook(byNumber(body.de)?.[0], { event: "messages.update", data: { keyId: body.id, status: body.status, fromMe: true, remoteJid: `${digits(body.para)}@s.whatsapp.net` } });
  if (p === "/qa/ia") return iaQueue.push(...body) && { ok: true };
  if (p === "/qa/mp/estado") {
    const o = mp.get(body.id);
    if (!o) return { erro: "não existe" };
    Object.assign(o, body.patch);
    if (body.aviso === false) return o;
    const billing = o.kind !== "order";
    const type = body.type ?? (o.kind === "order" ? "order" : o.kind === "preapproval" ? "subscription_preapproval" : o.kind === "authorized" ? "subscription_authorized_payment" : "payment");
    const secret = billing ? "qa-mp-billing-secret" : "qa-mp-secret";
    const path = billing ? "/api/billing/mercadopago" : "/api/payments/mercadopago";
    const send = async () => {
      const r = await fetch(`${APP}${path}?data.id=${o.id}&type=${type}`, { method: "POST", headers: { "content-type": "application/json", ...mpSign(o.id, secret) }, body: JSON.stringify({ type, data: { id: o.id }, user_id: body.userId ?? o.userId }) });
      return { status: r.status, body: await r.text() };
    };
    const first = await send();
    return { first, again: body.duplicar ? await send() : undefined };
  }
  // ---- Evolution
  if (p === "/instance/create") {
    if (inst.has(body.instanceName)) return [403, {}];
    inst.set(body.instanceName, { number: "", state: "close", webhook: "" });
    return {};
  }
  if ((m = p.match(/^\/instance\/connect\/(.+)$/))) {
    const i = inst.get(decodeURIComponent(m[1]));
    if (!i) return [404, {}];
    Object.assign(i, { number: digits(q.get("number")), state: "open" });
    return { pairingCode: "QA12QA34", code: "qa-qr" };
  }
  if ((m = p.match(/^\/instance\/connectionState\/(.+)$/))) {
    const i = inst.get(decodeURIComponent(m[1]));
    return i ? { instance: { state: i.state } } : [404, {}];
  }
  if ((m = p.match(/^\/instance\/(logout|delete)\/(.+)$/))) {
    const name = decodeURIComponent(m[2]);
    if (m[1] === "delete") inst.delete(name);
    else Object.assign(inst.get(name) ?? {}, { state: "close" });
    return {};
  }
  if (p === "/instance/fetchInstances") {
    const i = inst.get(q.get("instanceName"));
    return i ? [{ ownerJid: i.number ? `${i.number}@s.whatsapp.net` : null }] : [];
  }
  if ((m = p.match(/^\/webhook\/set\/(.+)$/))) {
    const i = inst.get(decodeURIComponent(m[1]));
    if (!i) return [404, {}];
    i.webhook = body.webhook.url;
    return {};
  }
  if ((m = p.match(/^\/message\/(sendText|sendMedia)\/(.+)$/))) {
    const i = inst.get(decodeURIComponent(m[2]));
    if (!i || i.state !== "open") return [404, {}];
    const id = "QA" + randomBytes(8).toString("hex").toUpperCase();
    // como no WhatsApp, o destino recebe um instante depois da resposta do envio
    wait(150).then(() => deliver(i.number, body.number, body.text ?? body.caption ?? "[mídia]", { id }));
    return { key: { id } };
  }
  if (p.startsWith("/chat/")) return [404, {}];
  // ---- Resend
  if (p === "/resend/emails") return emails.push(body) && { id: randomUUID() };
  // ---- IA (roteiro em /qa/ia; sem roteiro, responde texto neutro)
  if (p === "/anthropic/v1/messages") {
    calls.push({ ia: body.messages.at(-1), tools: body.tools?.map((t) => t.name) });
    const next = iaQueue.shift();
    const has = (n) => body.tools?.some((t) => t.name === n);
    const content = next ?? (has("responder") ? [{ type: "tool_use", id: "t" + randomUUID(), name: "responder", input: { tipo: "nao_entendi", texto: "Pode explicar de outro jeito?" } }] : [{ type: "text", text: '{"intent":"unclear"}' }]);
    return { id: "msg_qa", type: "message", role: "assistant", model: body.model, content, stop_reason: content.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 10, output_tokens: 10 } };
  }
  // ---- Mercado Pago
  if (p.startsWith("/mp/")) {
    const mpPath = p.slice(3);
    calls.push({ mp: `${method} ${mpPath}`, body });
    if (mpPath === "/oauth/token") return { access_token: "qa-token-" + (body.code ?? "r"), refresh_token: "qa-refresh", user_id: Number(digits(body.code).slice(0, 9) || 1000), live_mode: false, expires_in: 15552000, public_key: "TEST-qa" };
    if (mpPath === "/v1/orders") return order(body);
    if ((m = mpPath.match(/^\/v1\/orders\/(\w+)(\/cancel)?$/))) {
      const o = mp.get(m[1]);
      if (!o) return [404, {}];
      if (m[2]) Object.assign(o, { status: "canceled", status_detail: "canceled" });
      return o;
    }
    if (mpPath === "/preapproval" && method === "POST") {
      const id = "PRE" + randomBytes(8).toString("hex");
      const o = { ...body, id, kind: "preapproval", status: "pending", init_point: `${APP}/qa-mp/${id}`, next_payment_date: body.auto_recurring.start_date ?? new Date().toISOString() };
      mp.set(id, o);
      return o;
    }
    if ((m = mpPath.match(/^\/preapproval\/([\w-]+)$/))) {
      const o = mp.get(m[1]);
      if (!o) return [404, {}];
      if (method === "PUT") {
        const { auto_recurring, ...rest } = body;
        Object.assign(o, rest, auto_recurring ? { auto_recurring: { ...o.auto_recurring, ...auto_recurring } } : {});
      }
      return o;
    }
    if (mpPath === "/authorized_payments/search") return { results: [...mp.values()].filter((o) => o.kind === "authorized" && o.preapproval_id === q.get("preapproval_id")) };
    if ((m = mpPath.match(/^\/authorized_payments\/([\w-]+)$/))) return mp.get(m[1]) ?? [404, {}];
    if (mpPath === "/checkout/preferences") return mp.set("PREF" + body.external_reference, { kind: "preference", id: "PREF" + body.external_reference, ...body }) && { init_point: `${APP}/qa-mp/pref` };
    if (mpPath === "/v1/payments/search") return { results: [...mp.values()].filter((o) => o.kind === "payment" && o.external_reference === q.get("external_reference")) };
    if ((m = mpPath.match(/^\/v1\/payments\/([\w-]+)$/))) return mp.get(m[1]) ?? [404, {}];
  }
  if (p === "/qa/mp/criar") return mp.set(body.id, body) && body;
  return [404, { rota: p }];
}

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    try {
      const out = await route(req.method, new URL(req.url, "http://x"), raw && req.headers["content-type"]?.includes("json") ? JSON.parse(raw) : raw ? Object.fromEntries(new URLSearchParams(raw)) : {});
      const [status, data] = Array.isArray(out) && typeof out[0] === "number" ? out : [200, out];
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data ?? {}));
    } catch (e) {
      console.error(e);
      res.writeHead(500).end(String(e));
    }
  });
}).listen(PORT, () => console.log("externos em", PORT));
