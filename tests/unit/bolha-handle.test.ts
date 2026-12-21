import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";
import { handleBolha, type BolhaDeps } from "@/features/bolha/handle";
import {
  ASK_TEXT,
  ASK_WHICH_VIDEO,
  DISCLAIMER,
  HANDOFF_TEXT,
  LINK_EXPIRED_TEXT,
  LINK_LOCKED_TEXT,
  LINK_WRONG_TEXT,
  NOT_LINKED_TEXT,
  NO_VIDEO_TEXT,
  RESUMED_TEXT,
  STOPPED_TEXT,
  UNLINKED_TEXT,
  linkedText,
  menuText,
} from "@/features/bolha/menu";
import type { BolhaContact, BolhaStore, OutKind } from "@/features/bolha/types";
import type { InboundText } from "@/features/messaging/replies";
import type { BolhaOutput } from "@/features/bolha/reply";

const NOW = new Date("2026-12-07T15:00:00Z");
const PHONE = "+5511988887777";

/** Store em memória com o mesmo contrato do Postgres. */
function memoryStore() {
  const contacts = new Map<string, BolhaContact>();
  const ids = new Set<string>();
  const msgs: { phone: string; role: "in" | "out"; text: string; kind: string }[] = [];
  const store: BolhaStore = {
    async saveIncoming(m, now) {
      const existed = contacts.get(m.phone);
      const contact = existed ?? { phone: m.phone, firstSeenAt: now, optedOutAt: null, humanUntil: null };
      contacts.set(m.phone, contact);
      if (ids.has(m.id)) return { inserted: false, contact, isNew: false };
      ids.add(m.id);
      msgs.push({ phone: m.phone, role: "in", text: m.text, kind: m.kind });
      return { inserted: true, contact, isNew: !existed };
    },
    async saveOutgoing(m) {
      msgs.push({ phone: m.phone, role: "out", text: m.text, kind: m.kind });
    },
    async history(phone, limit) {
      return msgs
        .filter((x) => x.phone === phone)
        .slice(-limit)
        .map(({ role, text }) => ({ role, text }));
    },
    async setOptOut(phone, at) {
      contacts.get(phone)!.optedOutAt = at;
    },
    async setHumanUntil(phone, until) {
      contacts.get(phone)!.humanUntil = until;
    },
    async aiCountToday(phone) {
      return msgs.filter((x) => x.role === "out" && x.kind === "ai" && (phone === null || x.phone === phone)).length;
    },
  };
  return { store, contacts, msgs };
}

let n = 0;
const inbound = (text: string, extra: Partial<InboundText> = {}): InboundText => ({
  tenantId: "bolha",
  externalId: `M${++n}`,
  fromMe: false,
  phoneDigits: PHONE.slice(1),
  text,
  ...extra,
});

function setup(answer: BolhaOutput | null = { text: "Oi! Sou a Bolha.", handoff: false, video: null }) {
  const mem = memoryStore();
  const sendText = vi.fn().mockResolvedValue({ id: "out" });
  const sendVideo = vi.fn().mockResolvedValue({ id: "vid" });
  const ask = vi.fn().mockResolvedValue(answer);
  const notifyHuman = vi.fn().mockResolvedValue(undefined);
  const deps: BolhaDeps = {
    store: mem.store,
    port: fakePort({ sendText, sendVideo }),
    ask,
    notifyHuman,
    videos: { agenda: "https://cdn.test/agenda.mp4" },
    limits: { perPhone: 30, global: 2000 },
    now: () => NOW,
    pause: async () => {},
  };
  const sent = () => sendText.mock.calls.map((c) => c[1] as string);
  return { ...mem, deps, sendText, sendVideo, ask, notifyHuman, sent };
}

/** Já passou da primeira mensagem (sem o aviso de IA no caminho). */
async function warm(s: ReturnType<typeof setup>) {
  await handleBolha(inbound("oi"), s.deps);
  s.sendText.mockClear();
  s.ask.mockClear();
}

describe("handleBolha", () => {
  beforeEach(() => {
    n = 0;
  });

  it("ignora mensagem da própria instância sem gravar", async () => {
    const s = setup();
    expect(await handleBolha(inbound("oi", { fromMe: true }), s.deps)).toEqual({ handled: false, reason: "ignored" });
    expect(s.msgs).toHaveLength(0);
    expect(s.sendText).not.toHaveBeenCalled();
  });

  it("reenvio da Evolution (mesmo id) não responde de novo", async () => {
    const s = setup();
    const m = inbound("oi");
    await handleBolha(m, s.deps);
    expect(await handleBolha(m, s.deps)).toEqual({ handled: false, reason: "dup" });
    expect(s.sendText).toHaveBeenCalledTimes(1);
  });

  it("primeira resposta traz o aviso de IA; a segunda não", async () => {
    const s = setup();
    await handleBolha(inbound("oi"), s.deps);
    await handleBolha(inbound("e aí?"), s.deps);
    expect(s.sent()[0].startsWith(DISCLAIMER)).toBe(true);
    expect(s.sent()[1]).not.toContain(DISCLAIMER);
  });

  it("PARAR para de responder e VOLTAR retoma", async () => {
    const s = setup();
    await warm(s);
    expect((await handleBolha(inbound("Parar!"), s.deps)).reason).toBe("command");
    expect(s.sent()).toEqual([STOPPED_TEXT]);
    expect((await handleBolha(inbound("oi de novo"), s.deps)).reason).toBe("stopped");
    expect(s.sendText).toHaveBeenCalledTimes(1);
    await handleBolha(inbound("voltar"), s.deps);
    expect(s.sent().at(-1)).toBe(RESUMED_TEXT);
    expect(s.contacts.get(PHONE)!.optedOutAt).toBeNull();
  });

  it("em atendimento humano só avisa a equipe", async () => {
    const s = setup();
    await warm(s);
    s.contacts.get(PHONE)!.humanUntil = new Date(NOW.getTime() + 60_000);
    expect((await handleBolha(inbound("alguém aí?"), s.deps)).reason).toBe("human");
    expect(s.sendText).not.toHaveBeenCalled();
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "alguém aí?");
  });

  it.each(["atendente", "6"])("%s chama uma pessoa por 12 h", async (t) => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound(t), s.deps);
    expect(s.sent()).toEqual([HANDOFF_TEXT]);
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(NOW.getTime() + 12 * 3600_000));
    expect(s.notifyHuman).toHaveBeenCalled();
    expect(s.ask).not.toHaveBeenCalled();
  });

  it("pedido de vídeo com URL manda o vídeo", async () => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound("me manda o vídeo da agenda automática"), s.deps);
    expect(s.sendVideo).toHaveBeenCalledWith(PHONE, "https://cdn.test/agenda.mp4", expect.any(String));
    expect(s.ask).not.toHaveBeenCalled();
  });

  it("vídeo sem arquivo ainda manda o link do site", async () => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound("vídeo do plano empresa"), s.deps);
    expect(s.sendVideo).not.toHaveBeenCalled();
    expect(s.sent()).toEqual([NO_VIDEO_TEXT]);
  });

  it("vídeo sem dizer qual pergunta qual; a resposta seguinte manda", async () => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound("tem vídeo?"), s.deps);
    expect(s.sent()).toEqual([ASK_WHICH_VIDEO]);
    await handleBolha(inbound("agenda automática"), s.deps);
    expect(s.sendVideo).toHaveBeenCalledWith(PHONE, "https://cdn.test/agenda.mp4", expect.any(String));
  });

  it("áudio pede texto sem chamar a IA", async () => {
    const s = setup();
    await warm(s);
    expect((await handleBolha(inbound("[áudio]", { media: true }), s.deps)).reason).toBe("media");
    expect(s.sent()).toEqual([ASK_TEXT]);
    expect(s.ask).not.toHaveBeenCalled();
  });

  it("limite do telefone cai no menu", async () => {
    const s = setup();
    await warm(s);
    s.deps.limits = { perPhone: 1, global: 2000 };
    expect((await handleBolha(inbound("e o preço?"), s.deps)).reason).toBe("limit");
    expect(s.sent()).toEqual([menuText()]);
    expect(s.ask).not.toHaveBeenCalled();
  });

  it("teto global cai no menu", async () => {
    const s = setup();
    await warm(s);
    s.deps.limits = { perPhone: 30, global: 1 };
    expect((await handleBolha(inbound("e o preço?"), s.deps)).reason).toBe("limit");
  });

  it("IA fora do ar cai no menu", async () => {
    const s = setup(null);
    await warm(s);
    expect((await handleBolha(inbound("como funciona?"), s.deps)).reason).toBe("fallback");
    expect(s.sent()).toEqual([menuText()]);
  });

  it("vídeo que a pessoa não pediu não sai", async () => {
    const s = setup({ text: "A agenda automática marca sozinha.", handoff: false, video: "agenda" });
    await warm(s);
    await handleBolha(inbound("como funciona a agenda automática?"), s.deps);
    expect(s.sent()).toEqual(["A agenda automática marca sozinha."]);
    expect(s.sendVideo).not.toHaveBeenCalled();
  });

  it("IA pede pessoa: responde, marca atendimento e avisa", async () => {
    const s = setup();
    await warm(s);
    s.ask.mockResolvedValue({ text: "Vou chamar alguém da equipe!", handoff: true, video: null });
    await handleBolha(inbound("vocês emitem boleto para CNPJ?"), s.deps);
    expect(s.sent()).toEqual(["Vou chamar alguém da equipe!"]);
    expect(s.contacts.get(PHONE)!.humanUntil).not.toBeNull();
    expect(s.notifyHuman).toHaveBeenCalled();
  });

  it("resposta da IA fica gravada como ai (conta no limite)", async () => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound("quanto custa?"), s.deps);
    expect(s.msgs.filter((m) => m.role === "out" && (m.kind as OutKind) === "ai")).toHaveLength(2);
  });

  it("menu e número fora da lista mostram o menu", async () => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound("menu"), s.deps);
    await handleBolha(inbound("9"), s.deps);
    expect(s.sent()).toEqual([menuText(), menuText()]);
  });
});

describe("handleBolha com vínculo da conta", () => {
  beforeEach(() => {
    n = 0;
  });

  function linked(status: "linked" | "wrong" | "expired" | "locked" = "linked") {
    const s = setup();
    const redeem = vi.fn().mockResolvedValue(status === "linked" ? { status, tenantName: "Studio Lu" } : { status });
    const unlink = vi.fn().mockResolvedValue(true);
    const find = vi.fn().mockResolvedValue({ tenantId: "t1", tenantName: "Studio Lu" });
    const run = vi.fn().mockResolvedValue("ok");
    s.deps.links = { redeem, unlink, find };
    s.deps.account = vi.fn().mockReturnValue(run);
    return { ...s, redeem, unlink, find, run };
  }

  it("código certo liga o número e responde com o nome da conta, sem IA", async () => {
    const s = linked();
    await warm(s);
    expect((await handleBolha(inbound("123 456"), s.deps)).reason).toBe("link");
    expect(s.redeem).toHaveBeenCalledWith(PHONE, "123456", NOW);
    expect(s.sent()).toEqual([linkedText("Studio Lu")]);
    expect(s.ask).not.toHaveBeenCalled();
  });

  it("código errado, vencido ou travado tem resposta fixa", async () => {
    for (const [status, text] of [
      ["wrong", LINK_WRONG_TEXT],
      ["expired", LINK_EXPIRED_TEXT],
      ["locked", LINK_LOCKED_TEXT],
    ] as const) {
      const s = linked(status);
      await warm(s);
      await handleBolha(inbound("654321"), s.deps);
      expect(s.sent()).toEqual([text]);
    }
  });

  it("DESVINCULAR tira o vínculo", async () => {
    const s = linked();
    await warm(s);
    await handleBolha(inbound("desvincular"), s.deps);
    expect(s.unlink).toHaveBeenCalledWith(PHONE);
    expect(s.sent()).toEqual([UNLINKED_TEXT]);
    s.unlink.mockResolvedValueOnce(false);
    await handleBolha(inbound("desvincular"), s.deps);
    expect(s.sent().at(-1)).toBe(NOT_LINKED_TEXT);
  });

  it("número vinculado: a IA recebe a conta e as consultas dela", async () => {
    const s = linked();
    await warm(s);
    await handleBolha(inbound("meus lembretes não chegam"), s.deps);
    expect(s.find).toHaveBeenCalledWith(PHONE, NOW);
    expect(s.deps.account).toHaveBeenCalledWith("t1");
    const account = s.ask.mock.calls[0][2];
    expect(account.tenantName).toBe("Studio Lu");
    expect(account.run).toBe(s.run);
  });

  it("número sem vínculo: a IA não recebe conta", async () => {
    const s = linked();
    s.find.mockResolvedValue(null);
    await warm(s);
    await handleBolha(inbound("oi de novo"), s.deps);
    expect(s.ask.mock.calls[0][2]).toBeUndefined();
  });

  it("sem o vínculo configurado, 6 dígitos não são tratados como código", async () => {
    const s = setup();
    await warm(s);
    expect((await handleBolha(inbound("123456"), s.deps)).reason).not.toBe("link");
  });
});
