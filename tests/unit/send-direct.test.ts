import { describe, expect, it } from "vitest";
import { isJpeg, photoBody, sendDirect, sendDirectImage } from "@/features/messaging/send";
import { MessagingOfflineError, MessagingQuotaError, MessagingTransientError, type MessagingPort } from "@/features/messaging/port";
import { fakePort } from "../fake-port";

const port = (impl: MessagingPort["sendText"]): MessagingPort => (fakePort({ sendText: impl }));

describe("mensagem avulsa para a cliente", () => {
  it("envia para o número da cliente com o texto digitado", async () => {
    const sent: [string, string][] = [];
    const res = await sendDirect(
      port(async (to, text) => {
        sent.push([to, text]);
        return { id: "W1" };
      }),
      "+5511987654321",
      "Oi, Maria!",
    );
    expect(res).toEqual({ ok: true, data: { id: "W1" } });
    expect(sent).toEqual([["+5511987654321", "Oi, Maria!"]]);
  });
  it("sem WhatsApp configurado ou desconectado pede reconectar", async () => {
    expect(await sendDirect(null, "+5511987654321", "Oi")).toMatchObject({ ok: false, code: "WHATSAPP_OFFLINE" });
    const off = port(async () => {
      throw new MessagingOfflineError("401");
    });
    expect(await sendDirect(off, "+5511987654321", "Oi")).toMatchObject({ ok: false, code: "WHATSAPP_OFFLINE" });
  });
  it.each([
    ["no_balance", "MESSAGES_EXHAUSTED"],
    ["paused", "MESSAGES_PAUSED"],
  ] as const)("sem cota (%s) não pede reconectar: %s", async (reason, code) => {
    const blocked = port(async () => {
      throw new MessagingQuotaError(reason);
    });
    expect(await sendDirect(blocked, "+5511987654321", "Oi")).toMatchObject({ ok: false, code });
  });
  it("falha de rede deixa tentar de novo", async () => {
    const flaky = port(async () => {
      throw new MessagingTransientError("network");
    });
    expect(await sendDirect(flaky, "+5511987654321", "Oi")).toMatchObject({ ok: false, code: "WHATSAPP_UNAVAILABLE" });
  });
});

describe("foto avulsa para a cliente", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  const imagePort = (sendImage: NonNullable<MessagingPort["sendImage"]>): MessagingPort => ({
    ...fakePort({ sendText: async () => ({ id: null }) }),
    sendImage,
  });
  it("só aceita JPEG de verdade", () => {
    expect(isJpeg(jpeg)).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(isJpeg(new Uint8Array([]))).toBe(false);
  });
  it("envia em base64 com a legenda e registra como foto", async () => {
    const sent: [string, string, string][] = [];
    const res = await sendDirectImage(
      imagePort(async (to, b64, cap) => {
        sent.push([to, b64, cap]);
        return { id: "W2" };
      }),
      "+5511987654321",
      jpeg,
      "Olha!",
    );
    expect(res).toEqual({ ok: true, data: { id: "W2" } });
    expect(sent).toEqual([["+5511987654321", Buffer.from(jpeg).toString("base64"), "Olha!"]]);
    expect(photoBody("")).toBe("📷 Foto");
    expect(photoBody("Olha!")).toBe("📷 Foto\nOlha!");
  });
  it("sem WhatsApp, desconectado ou sem suporte a foto pede reconectar", async () => {
    expect(await sendDirectImage(null, "+5511987654321", jpeg, "")).toMatchObject({ code: "WHATSAPP_OFFLINE" });
    expect(await sendDirectImage(port(async () => ({ id: null })), "+5511987654321", jpeg, "")).toMatchObject({
      code: "WHATSAPP_OFFLINE",
    });
    const off = imagePort(async () => {
      throw new MessagingOfflineError("401");
    });
    expect(await sendDirectImage(off, "+5511987654321", jpeg, "")).toMatchObject({ code: "WHATSAPP_OFFLINE" });
  });
  it("falha de rede deixa tentar de novo", async () => {
    const flaky = imagePort(async () => {
      throw new MessagingTransientError("network");
    });
    expect(await sendDirectImage(flaky, "+5511987654321", jpeg, "")).toMatchObject({ code: "WHATSAPP_UNAVAILABLE" });
  });
});
