// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { gupshupTransport } from "@/features/messaging/gupshup";
import type { Notice } from "@/features/messaging/notice";
import { officialPort } from "@/features/messaging/official-port";
import { MessagingOfflineError, MessagingRejectedError, MessagingTransientError } from "@/features/messaging/port";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const sent = (id = "gs-1") => json({ messaging_product: "whatsapp", messages: [{ id }] });
const to = "+5511999990001";
const notice: Notice = {
  kind: "lembrete",
  vars: { nome: "Ana", data: "amanhã", hora: "14:00", servico: "Corte", salao: "Studio" },
  text: "Oi Ana, lembrete do seu horário",
};

function mk(f: ReturnType<typeof vi.fn>, o: { open?: boolean; token?: string | null; onUnauthorized?: () => Promise<void> } = {}) {
  const onUnauthorized = vi.fn(o.onUnauthorized ?? (async () => {}));
  const port = officialPort(
    gupshupTransport(
      { appId: "app-1", token: async () => (o.token === undefined ? "sk_app" : o.token), onUnauthorized },
      f as unknown as typeof fetch,
    ),
    { windowOpen: async () => o.open ?? true, templateReady: async () => true },
  );
  return { port, onUnauthorized };
}
const failure = (p: Promise<unknown>) =>
  p.then(
    () => Promise.reject(new Error("esperava erro")),
    (e: Error & { notSent?: boolean }) => e,
  );

afterEach(() => vi.restoreAllMocks());

describe("envio pela Gupshup", () => {
  it("texto na janela aberta: URL, token puro, corpo da Cloud API e id devolvido", async () => {
    const f = vi.fn().mockResolvedValue(sent("gs-9"));
    expect(await mk(f).port.sendText(to, "oi")).toEqual({ id: "gs-9" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://partner.gupshup.io/partner/app/app-1/v3/message");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "sk_app", "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "5511999990001",
      type: "text",
      text: { body: "oi" },
    });
  });

  it("resposta sem id da mensagem: id null", async () => {
    const f = vi.fn().mockResolvedValue(json({}));
    expect(await mk(f).port.sendText(to, "oi")).toEqual({ id: null });
  });

  it("janela fechada: sendText recusa sem rede; sendNotice sai como modelo", async () => {
    const f = vi.fn().mockResolvedValue(sent());
    const { port } = mk(f, { open: false });
    await expect(port.sendText(to, "oi")).rejects.toThrow("window_closed");
    expect(f).not.toHaveBeenCalled();
    await port.sendNotice(to, notice);
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body.type).toBe("template");
    expect(body.template.name).toBe("bubbly_lembrete");
    expect(body.template.language).toEqual({ code: "pt_BR" });
  });

  it("janela fechou entre a consulta e o envio (131047): reenvia como modelo", async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ error: { code: 131047, message: "texto" } }, 400)).mockResolvedValue(sent("gs-2"));
    expect(await mk(f).port.sendNotice(to, notice)).toEqual({ id: "gs-2" });
    expect(JSON.parse(f.mock.calls[1][1].body).type).toBe("template");
  });

  it("foto: sobe como multipart e manda a mensagem com o mediaId", async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ mediaId: "m-1" })).mockResolvedValue(sent());
    await mk(f).port.sendImage!(to, Buffer.from("jpg").toString("base64"), "legenda");
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://partner.gupshup.io/partner/app/app-1/media");
    expect(init.headers).toEqual({ Authorization: "sk_app" });
    const form = init.body as FormData;
    expect(form.get("file_type")).toBe("image/jpeg");
    expect((form.get("file") as Blob).type).toBe("image/jpeg");
    expect(JSON.parse(f.mock.calls[1][1].body).image).toEqual({ id: "m-1", caption: "legenda" });
  });

  it("foto sem mediaId: falha temporária, sem mandar a mensagem", async () => {
    const f = vi.fn().mockResolvedValue(json({}));
    await expect(mk(f).port.sendImage!(to, "eA==", "")).rejects.toThrow("media_without_id");
    expect(f).toHaveBeenCalledTimes(1);
  });

  const sendPhoto = async (...answers: (Response | Error)[]) => {
    const f = vi.fn();
    for (const a of answers) if (a instanceof Error) f.mockRejectedValueOnce(a);
    else f.mockResolvedValueOnce(a);
    return { e: await failure(mk(f).port.sendImage!(to, "eA==", "")), f };
  };

  it.each([
    ["rede", new TypeError("fetch failed")],
    ["500", json({}, 500)],
    ["sem mediaId", json({})],
  ])("falha temporária ao subir a foto (%s): nada saiu", async (_, res) => {
    const { e, f } = await sendPhoto(res);
    expect(e).toBeInstanceOf(MessagingTransientError);
    expect(e.notSent).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("falha no envio da mensagem, depois do upload: pode ter saído", async () => {
    const { e } = await sendPhoto(json({ mediaId: "m-1" }), json({}, 500));
    expect(e.notSent).toBe(false);
  });
});

describe("tradução dos erros", () => {
  const send = async (res: Response | Error, o: Parameters<typeof mk>[1] = {}) => {
    const f = res instanceof Error ? vi.fn().mockRejectedValue(res) : vi.fn().mockResolvedValue(res);
    const m = mk(f, o);
    const e = await failure(m.port.sendText(to, "oi"));
    return { e, f, ...m };
  };

  it("sem token: offline, sem rede", async () => {
    const { e, f, onUnauthorized } = await send(sent(), { token: null });
    expect(e).toBeInstanceOf(MessagingOfflineError);
    expect(f).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("401: offline e descarta o token; 403: offline sem descartar", async () => {
    const a = await send(json({ status: "error" }, 401));
    expect(a.e).toBeInstanceOf(MessagingOfflineError);
    expect(a.onUnauthorized).toHaveBeenCalledTimes(1);
    const b = await send(json({}, 403));
    expect(b.e).toBeInstanceOf(MessagingOfflineError);
    expect(b.onUnauthorized).not.toHaveBeenCalled();
  });

  it("falha ao descartar o token não troca o erro", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { e } = await send(json({}, 401), {
      onUnauthorized: async () => {
        throw new Error("banco");
      },
    });
    expect(e).toBeInstanceOf(MessagingOfflineError);
  });

  it.each([
    ["429", json({}, 429)],
    ["código 4001", json({ code: 4001 }, 400)],
    ["código 4001 em texto", json({ error: { code: "4001" } }, 400)],
    ["4001 num 2xx", json({ status: "error", code: 4001 })],
    ["código 4 da Meta", json({ error: { code: 4 } }, 400)],
    ["código 80007 da Meta", json({ error: { code: 80007 } }, 400)],
    ["código 130429 da Meta", json({ error: { code: 130429 } }, 400)],
    ["código 131056 da Meta", json({ error: { code: 131056 } }, 400)],
  ])("limite de taxa (%s): temporário e nada saiu", async (_, res) => {
    const { e } = await send(res);
    expect(e).toBeInstanceOf(MessagingTransientError);
    expect(e.notSent).toBe(true);
  });

  it.each([
    ["código 1003 num 4xx", json({ code: 1003 }, 400)],
    ["código 1003 num 2xx", json({ status: "error", code: 1003 })],
    ["código 1003 em texto", json({ status: "error", error: { code: "1003" } })],
    ["mensagem", json({ status: "error", message: "Wallet Balance Low" }, 400)],
    ["mensagem no formato da Meta", json({ error: { message: "wallet balance is low" } }, 402)],
  ])("carteira vazia (%s): temporário, nada saiu e log de erro sem dado pessoal", async (_, res) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { e } = await send(res);
    expect(e).toBeInstanceOf(MessagingTransientError);
    expect(e).toMatchObject({ message: "wallet_empty", notSent: true });
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0][0]);
    expect(line).toContain("gupshup_wallet_empty");
    expect(line).not.toMatch(/999990001|sk_app|balance/i);
  });

  it.each([
    ["rede", new TypeError("fetch failed")],
    ["tempo esgotado", Object.assign(new Error("x"), { name: "TimeoutError" })],
    ["500", json({}, 500)],
    ["503", json({}, 503)],
  ])("%s: temporário sem certeza de que não saiu", async (_, res) => {
    const { e } = await send(res);
    expect(e).toBeInstanceOf(MessagingTransientError);
    expect(e.notSent).toBe(false);
  });

  it.each([
    [json({ error: { code: 131026, message: "+5511999990001 sk_app" } }, 400), "131026"],
    [json({ status: "error", message: "+5511999990001" }, 400), "400"],
    [json({}, 404), "404"],
    [json({ status: "error", message: "+5511999990001" }), "200"],
    [json({ status: "error", code: "131047" }), "131047"],
  ])("demais recusas: Rejected só com o código (%#)", async (res, reason) => {
    const { e } = await send(res);
    expect(e).toBeInstanceOf(MessagingRejectedError);
    expect(e.message).toBe(reason);
  });
});
