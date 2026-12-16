// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseMetaEvents } from "@/features/messaging/meta-events";
import { parseMetaWebhook } from "@/features/messaging/meta-webhook";

const body = (field: string, value: unknown, id = "WABA1") => ({ entry: [{ id, changes: [{ field, value }] }] });
const tenant = async () => "t1";

describe("eco do app (smb_message_echoes)", () => {
  const echo = body("smb_message_echoes", {
    metadata: { phone_number_id: "PN1" },
    message_echoes: [{ id: "wamid.e1", from: "5511900000000", to: "5511933334444", type: "text", text: { body: "Te espero!" } }],
  });
  it("vira mensagem nossa, na conversa de quem recebeu", async () => {
    const { inbound } = await parseMetaWebhook(echo, tenant);
    expect(inbound).toEqual([
      { tenantId: "t1", externalId: "wamid.e1", fromMe: true, phoneDigits: "5511933334444", text: "Te espero!" },
    ]);
  });
  it("sem destinatário é ignorado", async () => {
    const semTo = body("smb_message_echoes", {
      metadata: { phone_number_id: "PN1" },
      message_echoes: [{ id: "x", from: "5511900000000", type: "text", text: { body: "oi" } }],
    });
    expect((await parseMetaWebhook(semTo, tenant)).inbound).toEqual([]);
  });
});

describe("parseMetaEvents", () => {
  it("status do modelo", () => {
    const v = { event: "REJECTED", message_template_name: "bubbly_lembrete", message_template_category: "UTILITY", reason: "INVALID_FORMAT" };
    expect(parseMetaEvents(body("message_template_status_update", v))).toEqual([
      { wabaId: "WABA1", type: "template", name: "bubbly_lembrete", status: "REJECTED", category: "UTILITY", reason: "INVALID_FORMAT" },
    ]);
  });
  it("motivo NONE vira null", () => {
    const v = { event: "APPROVED", message_template_name: "bubbly_pacote", reason: "NONE" };
    expect(parseMetaEvents(body("message_template_status_update", v))[0]).toMatchObject({ category: null, reason: null });
  });
  it("troca de categoria só com previous_category", () => {
    const v = { message_template_name: "bubbly_lembrete", previous_category: "UTILITY", new_category: "MARKETING" };
    expect(parseMetaEvents(body("template_category_update", v))).toEqual([
      { wabaId: "WABA1", type: "category", name: "bubbly_lembrete", category: "MARKETING" },
    ]);
    const aviso = { message_template_name: "bubbly_lembrete", new_category: "UTILITY", correct_category: "MARKETING" };
    expect(parseMetaEvents(body("template_category_update", aviso))).toEqual([]);
  });
  it("PARTNER_REMOVED usa a WABA de waba_info, não o entry.id", () => {
    const v = { event: "PARTNER_REMOVED", waba_info: { waba_id: "WABA9" }, disconnection_info: { reason: "PRIMARY_INACTIVITY" } };
    expect(parseMetaEvents(body("account_update", v, "OUTRO"))).toEqual([
      { wabaId: "WABA9", type: "removed", reason: "PRIMARY_INACTIVITY" },
    ]);
  });
  it("offboarded e reconnected usam o entry.id", () => {
    expect(parseMetaEvents(body("account_update", { event: "ACCOUNT_OFFBOARDED" }))).toEqual([
      { wabaId: "WABA1", type: "removed", reason: null },
    ]);
    expect(parseMetaEvents(body("account_update", { event: "ACCOUNT_RECONNECTED" }))).toEqual([
      { wabaId: "WABA1", type: "reconnected" },
    ]);
  });
  it("lixo não lança e não vira evento", () => {
    for (const b of [null, 1, {}, body("account_update", null), body("messages", {}), body("account_update", { event: "OUTRA" })])
      expect(parseMetaEvents(b)).toEqual([]);
  });
});
