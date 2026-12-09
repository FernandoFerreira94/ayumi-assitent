import { describe, expect, it, vi } from "vitest";
import { evolutionMessaging } from "@/features/messaging/evolution";
import { MessagingOfflineError, MessagingRejectedError } from "@/features/messaging/port";

const cfg = { baseUrl: "https://evo.test/", apiKey: "k", instance: "bubbly-bolha" };
const res = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("evolutionMessaging.sendVideo", () => {
  it("manda o vídeo por URL com legenda", async () => {
    const f = vi.fn().mockResolvedValue(res(201, { key: { id: "V1" } }));
    const out = await evolutionMessaging(cfg, f).sendVideo!("+5511999990000", "https://cdn.test/v.mp4", "Olha só");
    expect(out).toEqual({ id: "V1" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://evo.test/message/sendMedia/bubbly-bolha");
    expect(JSON.parse(init.body)).toEqual({
      number: "5511999990000",
      mediatype: "video",
      media: "https://cdn.test/v.mp4",
      caption: "Olha só",
    });
  });

  it("400 é recusa e 401 é desconectado", async () => {
    await expect(
      evolutionMessaging(cfg, vi.fn().mockResolvedValue(res(400))).sendVideo!("+5511999990000", "u", "c"),
    ).rejects.toBeInstanceOf(MessagingRejectedError);
    await expect(
      evolutionMessaging(cfg, vi.fn().mockResolvedValue(res(401))).sendVideo!("+5511999990000", "u", "c"),
    ).rejects.toBeInstanceOf(MessagingOfflineError);
  });

  it("número que não é E.164 nem sai", async () => {
    const f = vi.fn();
    await expect(evolutionMessaging(cfg, f).sendVideo!("anon:1", "u", "c")).rejects.toThrow("not_e164");
    expect(f).not.toHaveBeenCalled();
  });
});

describe("evolutionMessaging.sendImage", () => {
  it("manda a foto em base64 como JPEG com legenda", async () => {
    const f = vi.fn().mockResolvedValue(res(201, { key: { id: "I1" } }));
    const out = await evolutionMessaging(cfg, f).sendImage!("+5511999990000", "QUJD", "Seu corte");
    expect(out).toEqual({ id: "I1" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://evo.test/message/sendMedia/bubbly-bolha");
    expect(JSON.parse(init.body)).toEqual({
      number: "5511999990000",
      mediatype: "image",
      mimetype: "image/jpeg",
      fileName: "foto.jpg",
      media: "QUJD",
      caption: "Seu corte",
    });
  });
});
