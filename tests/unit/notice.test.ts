import { describe, expect, it, vi } from "vitest";
import { evolutionMessaging } from "@/features/messaging/evolution";
import { TEMPLATE_VARS, assertNoticeVars, buildNotice, type Notice } from "@/features/messaging/notice";
import {
  MessagingOfflineError,
  MessagingRejectedError,
  MessagingTransientError,
  type MessagingPort,
} from "@/features/messaging/port";
import { sendNoticeDirect } from "@/features/messaging/send";
import { noticeVars } from "@/features/reminders/text";

const cfg = { baseUrl: "https://evo.test/", apiKey: "k", instance: "ayumi" };
const lembrete: Notice = {
  kind: "lembrete",
  vars: { nome: "Ana", data: "amanhã", hora: "15:00", servico: "Gel", salao: "Estúdio" },
  text: "Oi! Passando para lembrar do seu horário",
};

describe("TEMPLATE_VARS (spec 4.5)", () => {
  it("segue a ordem das variáveis de cada modelo", () => {
    expect(TEMPLATE_VARS).toEqual({
      lembrete: ["nome", "data", "hora", "servico", "salao"],
      agendamento_confirmado: ["nome", "data", "hora", "servico"],
      remarcacao: ["nome", "data", "hora"],
      cancelamento: ["nome", "data", "hora"],
      cobranca: ["nome", "valor", "link"],
      link_vencido: ["nome", "data", "hora"],
      pacote: ["nome", "servico", "sessoes"],
      pagamento_recebido: ["nome", "valor"],
      preco_alterado: ["nome", "servico", "data", "hora", "valor"],
      aniversario: ["nome"],
      codigo: ["codigo"],
    });
  });
});

describe("assertNoticeVars / buildNotice", () => {
  it("passa com todas as variáveis e lança com a que faltar", () => {
    expect(() => assertNoticeVars(lembrete)).not.toThrow();
    const short = { ...lembrete.vars };
    delete short.salao;
    expect(() => assertNoticeVars({ ...lembrete, vars: short })).toThrow("notice_vars_missing:lembrete:salao");
  });
  it("monta só as variáveis do modelo e lança se a origem não tiver todas", () => {
    const n = buildNotice("cobranca", "texto", { nome: "Ana", valor: "R$ 30,00", link: "https://x", extra: "fora" });
    expect(n).toEqual({ kind: "cobranca", vars: { nome: "Ana", valor: "R$ 30,00", link: "https://x" }, text: "texto" });
    expect(() => buildNotice("cobranca", "texto", { nome: "Ana", valor: "R$ 30,00" })).toThrow(
      "notice_vars_missing:cobranca:link",
    );
  });
  it("noticeVars (horário) alimenta lembrete, agendamento, remarcação, cancelamento e link vencido", () => {
    const now = new Date("2030-03-10T15:00:00Z");
    const a = { client: "Ana Lima", service: "Gel", startsAt: new Date("2030-03-11T18:30:00Z") };
    const vars = noticeVars(a, now, { name: "Estúdio" }, "word");
    expect(vars).toEqual({ nome: "Ana", data: "amanhã", hora: "15:30", servico: "Gel", salao: "Estúdio" });
    for (const kind of ["lembrete", "agendamento_confirmado", "remarcacao", "cancelamento", "link_vencido"] as const)
      expect(() => buildNotice(kind, "t", noticeVars(a, now, { name: "Estúdio" }))).not.toThrow();
    expect(noticeVars(a, now).data).toBe("amanhã, dia 11/03");
  });
});

describe("Evolution sendNotice", () => {
  it("faz o mesmo POST sendText, com o texto pronto do aviso", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ key: { id: "3EB0" } }) });
    const port = evolutionMessaging(cfg, f as unknown as typeof fetch);
    expect(await port.sendNotice("+5511987654321", lembrete)).toEqual({ id: "3EB0" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://evo.test/message/sendText/ayumi");
    expect(init.headers.apikey).toBe("k");
    // Nenhuma variável nem tipo de modelo vai para a Evolution: o corpo é idêntico ao de sendText
    expect(JSON.parse(init.body)).toEqual({ number: "5511987654321", text: lembrete.text });
  });
  it("recusa o que não é telefone, como sendText", async () => {
    const f = vi.fn();
    const port = evolutionMessaging(cfg, f as unknown as typeof fetch);
    await expect(port.sendNotice("anon:1", lembrete)).rejects.toBeInstanceOf(MessagingRejectedError);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("sendNoticeDirect", () => {
  const port = (impl: MessagingPort["sendNotice"]): MessagingPort => ({ sendText: vi.fn(), sendNotice: impl });
  it("envia o aviso inteiro (tipo, variáveis e texto) para a porta", async () => {
    const sendNotice = vi.fn(async () => ({ id: "W1" }));
    expect(await sendNoticeDirect(port(sendNotice), "+5511987654321", lembrete)).toEqual({ ok: true, data: { id: "W1" } });
    expect(sendNotice).toHaveBeenCalledWith("+5511987654321", lembrete);
  });
  it("janela fechada e modelo não aprovado têm erro próprio, não o de número inválido", async () => {
    const code = async (reason: string) =>
      sendNoticeDirect(port(async () => Promise.reject(new MessagingRejectedError(reason))), "+55", lembrete);
    expect(await code("window_closed")).toMatchObject({ code: "WINDOW_CLOSED" });
    expect(await code("131047")).toMatchObject({ code: "WINDOW_CLOSED" });
    expect(await code("template_not_ready")).toMatchObject({ code: "TEMPLATE_NOT_READY" });
  });
  it("traduz os erros como sendDirect", async () => {
    const err = (e: Error) => port(async () => Promise.reject(e));
    expect(await sendNoticeDirect(null, "+55", lembrete)).toMatchObject({ code: "WHATSAPP_OFFLINE" });
    expect(await sendNoticeDirect(err(new MessagingOfflineError("401")), "+55", lembrete)).toMatchObject({
      code: "WHATSAPP_OFFLINE",
    });
    expect(await sendNoticeDirect(err(new MessagingRejectedError("400")), "+55", lembrete)).toMatchObject({
      code: "WHATSAPP_INVALID_NUMBER",
    });
    expect(await sendNoticeDirect(err(new MessagingTransientError("503")), "+55", lembrete)).toMatchObject({
      code: "WHATSAPP_UNAVAILABLE",
    });
  });
});
