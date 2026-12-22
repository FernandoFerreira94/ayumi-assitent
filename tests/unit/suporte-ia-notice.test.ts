import { beforeEach, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";
import { MessagingRejectedError, MessagingTransientError } from "@/features/messaging/port";
import { sendSupportNotice, type NoticeDeps } from "@/features/suporte-ia/notice";
import { renderTemplate } from "@/features/suporte-ia/templates";

const NOW = new Date("2026-12-21T15:00:00Z");
const PHONE = "+5511988887777";
const TENANT = "t-1";

describe("aviso ativo pelo número de suporte", () => {
  let sent: { to: string; text: string }[];
  let saved: Map<string, { phone: string; text: string }>;
  let sendError: Error | null;
  let deps: NoticeDeps;

  beforeEach(() => {
    sent = [];
    saved = new Map();
    sendError = null;
    deps = {
      enabled: true,
      owner: async () => ({ phone: PHONE, name: "Lia" }),
      optedOut: async () => false,
      port: fakePort({
        sendText: async (to, text) => {
          if (sendError) throw sendError;
          sent.push({ to, text });
          return { id: null };
        },
      }),
      claim: async (n) => {
        if (saved.has(n.id)) return false;
        saved.set(n.id, { phone: n.phone, text: n.text });
        return true;
      },
      release: async (id) => void saved.delete(id),
      now: () => NOW,
    };
  });
  const send = (key = "2026-12-22") => sendSupportNotice(TENANT, "teste_acaba_amanha", key, deps);

  it("envia o template com o nome da dona e guarda na conversa", async () => {
    const text = renderTemplate("teste_acaba_amanha", { nome: "Lia" });
    expect(await send()).toBe("enviado");
    expect(sent).toEqual([{ to: PHONE, text }]);
    expect([...saved.values()]).toEqual([{ phone: PHONE, text }]);
  });

  it("desligado: não envia nem guarda", async () => {
    deps.enabled = false;
    expect(await send()).toBe("desligado");
    expect(sent).toEqual([]);
    expect(saved.size).toBe(0);
  });

  it("sem número de suporte configurado: desligado", async () => {
    deps.port = null;
    expect(await send()).toBe("desligado");
    expect(saved.size).toBe(0);
  });

  it("quem mandou PARAR não recebe", async () => {
    deps.optedOut = async (phone) => phone === PHONE;
    expect(await send()).toBe("opt_out");
    expect(sent).toEqual([]);
    expect(saved.size).toBe(0);
  });

  it("dona sem telefone: não envia", async () => {
    deps.owner = async () => null;
    expect(await send()).toBe("sem_telefone");
    expect(sent).toEqual([]);
  });

  it("o mesmo aviso não sai duas vezes; outro período sai", async () => {
    expect(await send()).toBe("enviado");
    expect(await send()).toBe("ja_enviado");
    expect(sent).toHaveLength(1);
    expect(await send("2027-01-07")).toBe("enviado");
  });

  it("falha temporária libera a reserva para a próxima rodada", async () => {
    sendError = new MessagingTransientError("503");
    await expect(send()).rejects.toThrow("503");
    sendError = null;
    expect(await send()).toBe("enviado");
  });

  it("número sem WhatsApp: não tenta de novo a cada hora", async () => {
    sendError = new MessagingRejectedError("400");
    expect(await send()).toBe("recusado");
    sendError = null;
    expect(await send()).toBe("ja_enviado");
    expect(sent).toEqual([]);
  });
});
