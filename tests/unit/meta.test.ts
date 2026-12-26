import { describe, expect, it, vi } from "vitest";
import { metaMessaging } from "@/features/messaging/meta";
import type { Notice } from "@/features/messaging/notice";
import { MessagingOfflineError, MessagingRejectedError, MessagingTransientError } from "@/features/messaging/port";

const base = { graphVersion: "v99.0", phoneNumberId: "1234567890", accessToken: "token-falso" };
const ok = (id = "wamid.ABC") => ({ ok: true, status: 200, json: async () => ({ messages: [{ id }] }) }) as unknown as Response;
const fail = (status: number, code?: number) =>
  ({ ok: false, status, json: async () => (code ? { error: { code } } : {}) }) as unknown as Response;
const mk = (f: ReturnType<typeof vi.fn>, open = true, templateReady: (k: string) => Promise<boolean> = async () => true) =>
  metaMessaging({ ...base, windowOpen: async () => open, templateReady }, f as unknown as typeof fetch);
const notice: Notice = {
  kind: "lembrete",
  vars: { nome: "Ana", data: "amanhã", hora: "14:00", servico: "Corte", salao: "Studio" },
  text: "Oi Ana, lembrete do seu horário",
};
const to = "+5511987654321";

describe("Meta (WhatsApp Cloud API)", () => {
  it("texto: URL, cabeçalho, número só com dígitos e wamid", async () => {
    const f = vi.fn().mockResolvedValue(ok("wamid.XYZ"));
    expect(await mk(f).sendText(to, "oi")).toEqual({ id: "wamid.XYZ" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v99.0/1234567890/messages");
    expect(init.headers.Authorization).toBe("Bearer token-falso");
    expect(JSON.parse(init.body)).toMatchObject({
      messaging_product: "whatsapp",
      to: "5511987654321",
      type: "text",
      text: { body: "oi" },
    });
  });
  it("resposta sem corpo legível: id null", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => { throw new Error("x"); } });
    expect(await mk(f).sendText(to, "oi")).toEqual({ id: null });
  });
  it("não-E.164 é recusado sem chamar a API", async () => {
    const f = vi.fn();
    await expect(mk(f).sendText("anon:123", "oi")).rejects.toThrow(MessagingRejectedError);
    await expect(mk(f).sendNotice("anon:123", notice)).rejects.toThrow("not_e164");
    expect(f).not.toHaveBeenCalled();
  });
  it("sendText com janela fechada: Rejected sem chamar fetch", async () => {
    const f = vi.fn();
    await expect(mk(f, false).sendText(to, "oi")).rejects.toThrow("window_closed");
    expect(f).not.toHaveBeenCalled();
  });
  const media = () => ({ ok: true, status: 200, json: async () => ({ id: "m-1" }) }) as unknown as Response;
  const notSentOf = (f: ReturnType<typeof vi.fn>) =>
    mk(f).sendImage!(to, "eA==", "").then(
      () => Promise.reject(new Error("esperava erro")),
      (e: MessagingTransientError) => e.notSent,
    );
  it.each([
    ["rede", () => vi.fn().mockRejectedValue(new TypeError("fetch failed"))],
    ["500", () => vi.fn().mockResolvedValue(fail(500))],
  ])("falha temporária ao subir a foto (%s): nada saiu", async (_, f) => {
    const fake = f();
    expect(await notSentOf(fake)).toBe(true);
    expect(fake).toHaveBeenCalledTimes(1);
  });
  it("falha no envio da foto, depois do upload: pode ter saído", async () => {
    expect(await notSentOf(vi.fn().mockResolvedValueOnce(media()).mockResolvedValue(fail(500)))).toBe(false);
  });
  it("sendNotice com janela aberta manda texto", async () => {
    const f = vi.fn().mockResolvedValue(ok());
    await mk(f).sendNotice(to, notice);
    expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({ type: "text", text: { body: notice.text } });
  });
  it("sendNotice com janela fechada manda modelo, variáveis na ordem de TEMPLATE_VARS", async () => {
    const f = vi.fn().mockResolvedValue(ok());
    await mk(f, false).sendNotice(to, notice);
    expect(JSON.parse(f.mock.calls[0][1].body).template).toEqual({
      name: "bubbly_lembrete",
      language: { code: "pt_BR" },
      components: [
        { type: "body", parameters: ["Ana", "amanhã", "14:00", "Corte", "Studio"].map((text) => ({ type: "text", text })) },
      ],
    });
  });
  it("codigo com a janela fechada: corpo e botão levam o mesmo código", async () => {
    const f = vi.fn().mockResolvedValue(ok());
    await mk(f, false).sendNotice(to, { kind: "codigo", vars: { codigo: "482913" }, text: "Seu código: 482913" });
    const parameters = [{ type: "text", text: "482913" }];
    expect(JSON.parse(f.mock.calls[0][1].body).template).toEqual({
      name: "bubbly_codigo",
      language: { code: "pt_BR" },
      components: [
        { type: "body", parameters },
        { type: "button", sub_type: "url", index: "0", parameters },
      ],
    });
  });
  it("variável com quebra de linha ou espaços seguidos sai com espaços simples (a Meta recusa)", async () => {
    const f = vi.fn().mockResolvedValue(ok());
    await mk(f, false).sendNotice(to, { ...notice, vars: { ...notice.vars, servico: " Corte\n\n e \t  barba " } });
    expect(JSON.parse(f.mock.calls[0][1].body).template.components[0].parameters[3].text).toBe("Corte e barba");
  });
  it("modelo não aprovado: Rejected sem chamar a API", async () => {
    const f = vi.fn();
    const ready = vi.fn().mockResolvedValue(false);
    await expect(mk(f, false, ready).sendNotice(to, notice)).rejects.toThrow("template_not_ready");
    expect(ready).toHaveBeenCalledWith("lembrete");
    expect(f).not.toHaveBeenCalled();
  });
  it("janela aberta não consulta o modelo; o reenvio por 131047 consulta", async () => {
    const ready = vi.fn().mockResolvedValue(false);
    await mk(vi.fn().mockResolvedValue(ok()), true, ready).sendNotice(to, notice);
    expect(ready).not.toHaveBeenCalled();
    const f = vi.fn().mockResolvedValue(fail(400, 131047));
    await expect(mk(f, true, ready).sendNotice(to, notice)).rejects.toThrow("template_not_ready");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("131047 no texto: reenvia uma vez como modelo", async () => {
    const f = vi.fn().mockResolvedValueOnce(fail(400, 131047)).mockResolvedValueOnce(ok("wamid.T"));
    expect(await mk(f).sendNotice(to, notice)).toEqual({ id: "wamid.T" });
    expect(f).toHaveBeenCalledTimes(2);
    expect(JSON.parse(f.mock.calls[1][1].body).type).toBe("template");
  });
  it("131047 duas vezes: Rejected, sem 3ª chamada", async () => {
    const f = vi.fn().mockResolvedValue(fail(400, 131047));
    await expect(mk(f).sendNotice(to, notice)).rejects.toThrow(MessagingRejectedError);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("modelo com variável vazia: Rejected e nenhuma chamada (janela fechada e reenvio por 131047)", async () => {
    const vazio: Notice = { kind: "cobranca", vars: { nome: "Ana", valor: "R$ 30", link: " " }, text: "cobrança" };
    const f = vi.fn();
    await expect(mk(f, false).sendNotice(to, vazio)).rejects.toThrow("empty_param");
    expect(f).not.toHaveBeenCalled();
    // texto com janela aberta segue normal
    const g = vi.fn().mockResolvedValue(ok());
    await mk(g).sendNotice(to, vazio);
    expect(g).toHaveBeenCalledTimes(1);
    // reenvio por 131047 também recusa o modelo vazio
    const h = vi.fn().mockResolvedValue(fail(400, 131047));
    await expect(mk(h).sendNotice(to, vazio)).rejects.toThrow("empty_param");
    expect(h).toHaveBeenCalledTimes(1);
  });
  it("classes de erro: 401/190 offline; 131026 rejected; 429/503/rede/timeout transient", async () => {
    const run = (r: Response) => mk(vi.fn().mockResolvedValue(r)).sendText(to, "oi");
    await expect(run(fail(401))).rejects.toThrow(MessagingOfflineError);
    await expect(run(fail(400, 190))).rejects.toThrow(MessagingOfflineError);
    await expect(run(fail(400, 131026))).rejects.toThrow(MessagingRejectedError);
    await expect(run(fail(400))).rejects.toThrow(MessagingRejectedError);
    await expect(run(fail(403))).rejects.toThrow(MessagingOfflineError);
    await expect(run(fail(400, 130429))).rejects.toThrow(MessagingTransientError);
    await expect(run(fail(400, 131056))).rejects.toThrow(MessagingTransientError);
    await expect(run(fail(400, 4))).rejects.toThrow(MessagingTransientError);
    await expect(run(fail(400, 80007))).rejects.toThrow(MessagingTransientError);
    await expect(run(fail(429))).rejects.toThrow(MessagingTransientError);
    await expect(run(fail(503))).rejects.toThrow(MessagingTransientError);
    await expect(mk(vi.fn().mockRejectedValue(new TypeError("fetch failed"))).sendText(to, "oi")).rejects.toThrow("network");
    const te = Object.assign(new Error("t"), { name: "TimeoutError" });
    await expect(mk(vi.fn().mockRejectedValue(te)).sendText(to, "oi")).rejects.toThrow("timeout");
  });
  it("só o limite de taxa garante que a mensagem não saiu (notSent)", async () => {
    const notSent = async (f: ReturnType<typeof vi.fn>) =>
      ((await mk(f).sendText(to, "oi").catch((e: unknown) => e)) as MessagingTransientError).notSent;
    const reply = (r: Response) => notSent(vi.fn().mockResolvedValue(r));
    for (const r of [fail(429), fail(400, 4), fail(400, 80007), fail(400, 130429), fail(400, 131056)])
      expect(await reply(r)).toBe(true);
    expect(await reply(fail(500))).toBe(false);
    expect(await reply(fail(503))).toBe(false);
    expect(await notSent(vi.fn().mockRejectedValue(new TypeError("fetch failed")))).toBe(false);
    expect(await notSent(vi.fn().mockRejectedValue(Object.assign(new Error("t"), { name: "TimeoutError" })))).toBe(false);
  });
  it("400 sem código: motivo do Rejected leva um trecho curto da explicação da Meta", async () => {
    const r = (error: object) =>
      mk(vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error }) })).sendText(to, "oi");
    await expect(r({ message: "Param to is invalid" })).rejects.toThrow("400: Param to is invalid");
    await expect(r({ code: 100, message: "m", error_data: { details: "d".repeat(300) } })).rejects.toThrow(`100: ${"d".repeat(120)}`);
    const e = await r({ message: "x".repeat(300) }).catch((x: Error) => x);
    expect((e as Error).message).toHaveLength("400: ".length + 120);
    // com código conhecido o motivo continua sendo só o código
    await expect(r({ code: 131026, message: "Undeliverable" })).rejects.toThrow(/^131026$/);
  });
});

describe("Meta: foto", () => {
  it("sobe a mídia e manda como imagem com legenda", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: "media-1" }) })
      .mockResolvedValueOnce(ok("wamid.F"));
    expect(await mk(f).sendImage!(to, "aGk=", "olha")).toEqual({ id: "wamid.F" });
    expect(f.mock.calls[0][0]).toBe("https://graph.facebook.com/v99.0/1234567890/media");
    const form = f.mock.calls[0][1].body as FormData;
    expect(form.get("messaging_product")).toBe("whatsapp");
    expect(form.get("type")).toBe("image/jpeg");
    expect(JSON.parse(f.mock.calls[1][1].body)).toMatchObject({ type: "image", image: { id: "media-1", caption: "olha" } });
  });
  it("janela fechada não sobe a mídia; erro no upload segue a mesma tradução", async () => {
    const f = vi.fn().mockResolvedValue(fail(401, 190));
    await expect(mk(f, false).sendImage!(to, "aGk=", "")).rejects.toThrow("window_closed");
    expect(f).not.toHaveBeenCalled();
    await expect(mk(f).sendImage!(to, "aGk=", "")).rejects.toThrow(MessagingOfflineError);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
