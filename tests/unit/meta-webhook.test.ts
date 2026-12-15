// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { parseMetaWebhook, verifyMetaSignature } from "@/features/messaging/meta-webhook";
import { phoneCandidates } from "@/features/messaging/replies";

const SECRET = "app-secret-falso";
const sign = (raw: string, secret = SECRET) => "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");

describe("verifyMetaSignature", () => {
  const raw = JSON.stringify({ a: 1 });
  it("assinatura certa passa", () => expect(verifyMetaSignature(raw, sign(raw), SECRET)).toBe(true));
  it("assinatura errada falha", () => expect(verifyMetaSignature(raw, sign(raw, "outro"), SECRET)).toBe(false));
  it("ausente ou vazia falha", () => {
    expect(verifyMetaSignature(raw, null, SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, "", SECRET)).toBe(false);
  });
  it("sem o prefixo sha256= falha", () => {
    expect(verifyMetaSignature(raw, sign(raw).slice(7), SECRET)).toBe(false);
  });
  it("tamanho diferente e hexadecimal inválido falham sem lançar", () => {
    expect(verifyMetaSignature(raw, "sha256=abc", SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, "sha256=" + "z".repeat(64), SECRET)).toBe(false);
  });
  it("corpo alterado falha", () => expect(verifyMetaSignature(raw + " ", sign(raw), SECRET)).toBe(false));
  it("sem segredo configurado falha", () => expect(verifyMetaSignature(raw, sign(raw, ""), "")).toBe(false));
});

const wrap = (value: Record<string, unknown>, pn = "PN1") => ({
  object: "whatsapp_business_account",
  entry: [
    {
      id: "waba",
      changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: pn }, ...value } }],
    },
  ],
});
const msg = (m: Record<string, unknown>) => wrap({ messages: [{ from: "5511988887777", id: "wamid.IN1", timestamp: "1", ...m }] });
const tenantIdFor = async (pn: string) => (pn === "PN1" ? "T1" : null);

describe("parseMetaWebhook", () => {
  it("texto simples, telefone só com dígitos", async () => {
    const r = await parseMetaWebhook(msg({ type: "text", text: { body: " 1 " } }), tenantIdFor);
    expect(r.deliveries).toEqual([]);
    expect(r.inbound).toEqual([
      { tenantId: "T1", externalId: "wamid.IN1", fromMe: false, phoneDigits: "5511988887777", text: "1" },
    ]);
  });

  it("from sem + acha a cliente gravada em +55 (mesmo formato da Evolution)", async () => {
    const [m] = (await parseMetaWebhook(msg({ type: "text", text: { body: "oi" } }), tenantIdFor)).inbound;
    expect(phoneCandidates(m.phoneDigits)).toContain("+5511988887777");
  });

  it("resposta citada: context.id vira quotedId", async () => {
    const [m] = (await parseMetaWebhook(msg({ type: "text", text: { body: "sim" }, context: { from: "x", id: "wamid.OUT" } }), tenantIdFor)).inbound;
    expect(m.quotedId).toBe("wamid.OUT");
  });

  it.each([
    ["Confirmar", "1"],
    ["Remarcar", "2"],
    ["Cancelar", "3"],
  ])("botão de modelo %s vira %s", async (title, digit) => {
    const [m] = (await parseMetaWebhook(msg({ type: "button", button: { text: title, payload: title }, context: { id: "wamid.OUT" } }), tenantIdFor)).inbound;
    expect(m.text).toBe(digit);
    expect(m.quotedId).toBe("wamid.OUT");
  });

  it("interactive button_reply mapeia pelo título", async () => {
    const [m] = (await parseMetaWebhook(msg({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "b1", title: "Remarcar" } } }), tenantIdFor)).inbound;
    expect(m.text).toBe("2");
  });

  it("botão com texto desconhecido segue como texto", async () => {
    const [m] = (await parseMetaWebhook(msg({ type: "button", button: { text: "Talvez", payload: "x" } }), tenantIdFor)).inbound;
    expect(m.text).toBe("Talvez");
  });

  it("imagem: attachment com o media_id e rótulo [foto] sem legenda", async () => {
    const [m] = (await parseMetaWebhook(msg({ type: "image", image: { id: "MEDIA1", mime_type: "image/jpeg", sha256: "x" } }), tenantIdFor)).inbound;
    expect(m).toMatchObject({ externalId: "wamid.IN1", text: "[foto]", media: true, attachment: { kind: "image", mime: "image/jpeg", externalId: "MEDIA1" } });
  });

  it("imagem com legenda usa a legenda", async () => {
    const [m] = (await parseMetaWebhook(msg({ type: "image", image: { id: "MEDIA1", mime_type: "image/png", caption: "comprovante" } }), tenantIdFor)).inbound;
    expect(m.text).toBe("comprovante");
    expect(m.media).toBeUndefined();
  });

  it("documento PDF e imagem entram; outros arquivos são ignorados", async () => {
    const pdf = (await parseMetaWebhook(msg({ type: "document", document: { id: "D1", mime_type: "application/pdf", filename: "c.pdf" } }), tenantIdFor)).inbound;
    expect(pdf[0]).toMatchObject({ text: "[documento]", attachment: { kind: "pdf", mime: "application/pdf", externalId: "D1" } });
    const img = (await parseMetaWebhook(msg({ type: "document", document: { id: "D2", mime_type: "image/png" } }), tenantIdFor)).inbound;
    expect(img[0].attachment).toMatchObject({ kind: "image", externalId: "D2" });
    const zip = (await parseMetaWebhook(msg({ type: "document", document: { id: "D3", mime_type: "application/zip" } }), tenantIdFor)).inbound;
    expect(zip).toEqual([]);
  });

  it("áudio vira rótulo; tipo sem suporte é ignorado", async () => {
    const [a] = (await parseMetaWebhook(msg({ type: "audio", audio: { id: "A1", mime_type: "audio/ogg" } }), tenantIdFor)).inbound;
    expect(a).toMatchObject({ text: "[áudio]", media: true });
    expect((await parseMetaWebhook(msg({ type: "unsupported" }), tenantIdFor)).inbound).toEqual([]);
    expect((await parseMetaWebhook(msg({ type: "reaction", reaction: { emoji: "x" } }), tenantIdFor)).inbound).toEqual([]);
  });

  it.each([
    ["sent", "sent"],
    ["delivered", "delivered"],
    ["read", "read"],
    ["failed", "failed"],
  ])("status %s vira DeliveryUpdate pelo wamid", async (status, delivery) => {
    const r = await parseMetaWebhook(wrap({ statuses: [{ id: "wamid.OUT", status, recipient_id: "5511988887777" }] }), tenantIdFor);
    expect(r.inbound).toEqual([]);
    expect(r.deliveries).toEqual([{ tenantId: "T1", externalId: "wamid.OUT", delivery }]);
  });

  it("status desconhecido é ignorado", async () => {
    expect((await parseMetaWebhook(wrap({ statuses: [{ id: "w", status: "deleted" }] }), tenantIdFor)).deliveries).toEqual([]);
  });

  it("phone_number_id desconhecido: nada processado, sem erro (Review Focus 4)", async () => {
    const r = await parseMetaWebhook(wrap({ messages: [{ from: "5511988887777", id: "w", type: "text", text: { body: "1" } }], statuses: [{ id: "w2", status: "read" }] }, "PN-FANTASMA"), tenantIdFor);
    expect(r).toEqual({ inbound: [], deliveries: [] });
  });

  it("consulta cada phone_number_id uma vez", async () => {
    const f = vi.fn(tenantIdFor);
    await parseMetaWebhook(wrap({ messages: [
      { from: "5511988887777", id: "a", type: "text", text: { body: "1" } },
      { from: "5511988887777", id: "b", type: "text", text: { body: "2" } },
    ] }), f);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("corpo malformado não lança", async () => {
    for (const b of [null, undefined, "x", 1, {}, { entry: "x" }, { entry: [null, { changes: [null, { value: null }] }] }]) {
      expect(await parseMetaWebhook(b, tenantIdFor)).toEqual({ inbound: [], deliveries: [] });
    }
  });
});

describe("verifyMetaSignature com bytes", () => {
  it("aceita Buffer e confere os bytes, não o texto decodificado", () => {
    const bytes = Buffer.from([0x7b, 0xff, 0xfe, 0x7d]); // UTF-8 inválido
    const sig = "sha256=" + createHmac("sha256", SECRET).update(bytes).digest("hex");
    expect(verifyMetaSignature(bytes, sig, SECRET)).toBe(true);
    expect(verifyMetaSignature(bytes.toString("utf8"), sig, SECRET)).toBe(false);
  });
});
