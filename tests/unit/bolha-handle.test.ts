import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";
import { handleBolha, type BolhaDeps } from "@/features/bolha/handle";
import {
  ASK_TEXT,
  ASK_WHICH_VIDEO,
  HANDOFF_TEXT,
  NO_VIDEO_TEXT,
  RESUMED_TEXT,
  STOPPED_TEXT,
  menuText,
} from "@/features/bolha/menu";
import type { BolhaContact, BolhaStore, OutKind } from "@/features/bolha/types";
import type { InboundText } from "@/features/messaging/replies";
import type { BolhaOutput } from "@/features/bolha/reply";
import { toText, type AgentInput, type AgentOutput } from "@/features/suporte-ia/agent";
import type { Sender } from "@/features/suporte-ia/identify";
import { INTRO } from "@/features/bolha/voice";
import { renderTemplate } from "@/features/suporte-ia/templates";
import { markSystem } from "@/features/support/messaging";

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
        .map(({ role, text, kind }) => ({ role, text, kind }));
    },
    async saveOwnerMessage(m, until, now) {
      const existed = contacts.get(m.phone);
      contacts.set(m.phone, {
        phone: m.phone,
        firstSeenAt: existed?.firstSeenAt ?? now,
        optedOutAt: existed?.optedOutAt ?? null,
        humanUntil: until,
      });
      if (ids.has(m.id)) return;
      ids.add(m.id);
      msgs.push({ phone: m.phone, role: "out", text: m.text, kind: "person" });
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

/** Já passou da primeira mensagem (sem a apresentação no caminho). */
async function warm(s: ReturnType<typeof setup>) {
  await handleBolha(inbound("oi"), s.deps);
  s.sendText.mockClear();
  s.ask.mockClear();
}

describe("handleBolha", () => {
  beforeEach(() => {
    n = 0;
  });

  it("eco do que a Bubbly enviou (com a marca) é ignorado sem gravar nem calar", async () => {
    const s = setup();
    await warm(s);
    const before = s.msgs.length;
    expect(await handleBolha(inbound(markSystem("oi").trim(), { fromMe: true }), s.deps)).toEqual({
      handled: false,
      reason: "ignored",
    });
    expect(s.msgs).toHaveLength(before);
    expect(s.contacts.get(PHONE)!.humanUntil).toBeNull();
    expect(s.sendText).not.toHaveBeenCalled();
  });

  describe("dono escreve pelo celular", () => {
    const H12 = 12 * 3600_000;

    it("sem a marca: cala a IA por 12 h, guarda no histórico e não envia nem chama a IA", async () => {
      const s = setup();
      await warm(s);
      expect(await handleBolha(inbound("Oi, já te ajudo!", { fromMe: true }), s.deps)).toEqual({
        handled: true,
        reason: "owner",
      });
      expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(NOW.getTime() + H12));
      expect(s.msgs.at(-1)).toMatchObject({ role: "out", kind: "person", text: "Oi, já te ajudo!" });
      expect(s.sendText).not.toHaveBeenCalled();
      expect(s.ask).not.toHaveBeenCalled();
    });

    it("cada mensagem dele renova o prazo", async () => {
      const s = setup();
      await warm(s);
      await handleBolha(inbound("primeira", { fromMe: true }), s.deps);
      const later = new Date(NOW.getTime() + 3 * 3600_000);
      s.deps.now = () => later;
      await handleBolha(inbound("segunda", { fromMe: true }), s.deps);
      expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(later.getTime() + H12));
    });

    it("áudio ou foto dele também cala", async () => {
      const s = setup();
      await warm(s);
      await handleBolha(inbound("[áudio]", { fromMe: true, media: true }), s.deps);
      expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(NOW.getTime() + H12));
    });

    it("número que nunca escreveu: cria o contato e cala", async () => {
      const s = setup();
      expect((await handleBolha(inbound("Oi!", { fromMe: true }), s.deps)).reason).toBe("owner");
      expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(NOW.getTime() + H12));
    });

    it("quem mandou PARAR continua em PARAR", async () => {
      const s = setup();
      await warm(s);
      const at = new Date("2026-12-01T00:00:00Z");
      s.contacts.get(PHONE)!.optedOutAt = at;
      await handleBolha(inbound("Oi!", { fromMe: true }), s.deps);
      expect(s.contacts.get(PHONE)!.optedOutAt).toEqual(at);
    });

    it("webhook repetido da mesma mensagem não duplica o histórico", async () => {
      const s = setup();
      await warm(s);
      const m = inbound("Oi!", { fromMe: true });
      await handleBolha(m, s.deps);
      const n1 = s.msgs.length;
      await handleBolha(m, s.deps);
      expect(s.msgs).toHaveLength(n1);
    });

    it("depois do dono, a pessoa escreve e não gera novo aviso", async () => {
      const s = setup();
      await warm(s);
      await handleBolha(inbound("Oi!", { fromMe: true }), s.deps);
      expect(await handleBolha(inbound("obrigada"), s.deps)).toEqual({ handled: true, reason: "human" });
      expect(s.notifyHuman).not.toHaveBeenCalled();
    });

    it("sem mensagem do dono desde a passagem, o aviso segue como antes", async () => {
      const s = setup();
      await warm(s);
      s.contacts.get(PHONE)!.humanUntil = new Date(NOW.getTime() + H12);
      await handleBolha(inbound("alô?"), s.deps);
      expect(s.notifyHuman).toHaveBeenCalledTimes(1);
    });
  });

  it("reenvio da Evolution (mesmo id) não responde de novo", async () => {
    const s = setup();
    const m = inbound("oi");
    await handleBolha(m, s.deps);
    expect(await handleBolha(m, s.deps)).toEqual({ handled: false, reason: "dup" });
    expect(s.sendText).toHaveBeenCalledTimes(1);
  });

  it("texto do modelo sai sem apresentação colada, e o nome Bolha vira Bubbly", async () => {
    const s = setup();
    await handleBolha(inbound("oi"), s.deps);
    expect(s.sent()).toEqual(["Oi! Sou a Bubbly."]);
  });

  it("texto fixo se apresenta só na primeira resposta", async () => {
    const s = setup(null);
    await handleBolha(inbound("oi"), s.deps);
    await handleBolha(inbound("e aí?"), s.deps);
    expect(s.sent()).toEqual([`${INTRO}\n\n${menuText()}`, menuText()]);
  });

  it("conversa antiga chega ao modelo sem a apresentação e o nome de antes", async () => {
    const s = setup();
    await warm(s);
    await s.deps.store.saveOutgoing(
      { phone: PHONE, text: "Sou a Bolha, assistente virtual da Bubbly. Para parar, mande PARAR.\n\nAqui é a Bolha!", kind: "ai" },
      NOW,
    );
    await handleBolha(inbound("tudo bem?"), s.deps);
    expect(s.ask.mock.calls[0][0].at(-1)).toEqual({ role: "out", text: "Aqui é a Bubbly!" });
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
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "alguém aí?", "esperando");
  });

  it.each(["atendente", "6"])("%s chama uma pessoa e espera a equipe por 30 min", async (t) => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound(t), s.deps);
    expect(s.sent()).toEqual([HANDOFF_TEXT]);
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(NOW.getTime() + 30 * 60_000));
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
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "vocês emitem boleto para CNPJ?", "nao_sei");
  });

  it("pedido de atendente avisa com o motivo pediu_pessoa", async () => {
    const s = setup();
    await warm(s);
    await handleBolha(inbound("quero falar com um atendente"), s.deps);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "quero falar com um atendente", "pediu_pessoa");
  });

  it("durante o silêncio, a pessoa que escreve de novo avisa com o motivo esperando", async () => {
    const s = setup();
    await warm(s);
    s.contacts.get(PHONE)!.humanUntil = new Date(NOW.getTime() + 60_000);
    await handleBolha(inbound("alô?"), s.deps);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "alô?", "esperando");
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

describe("handleBolha com a IA de suporte", () => {
  beforeEach(() => {
    n = 0;
  });

  const OWNER: Sender = { kind: "owner", tenants: [{ id: "t1", name: "Bella" }] };

  function withSupport(output: AgentOutput, opts: { sender?: Sender; link?: { tenantId: string | null; verified: boolean } } = {}) {
    const s = setup();
    const run = vi.fn<(i: AgentInput) => Promise<{ output: AgentOutput }>>().mockResolvedValue({ output });
    const identify = vi.fn().mockResolvedValue(opts.sender ?? OWNER);
    const contact = vi.fn().mockResolvedValue(opts.link ?? { tenantId: null, verified: false });
    s.deps.support = { run, identify, contact };
    return { ...s, run, identify, contact };
  }

  it("mensagem comum vai para o agente e a resposta sai como ai", async () => {
    const s = withSupport({ kind: "reply", text: "Para marcar, toque em Agenda 💜" });
    await warm(s);
    expect(await handleBolha(inbound("como marco horário?"), s.deps)).toEqual({ handled: true, reason: "support" });
    expect(s.ask).not.toHaveBeenCalled();
    expect(s.sent()).toEqual(["Para marcar, toque em Agenda 💜"]);
    expect(s.msgs.at(-1)).toMatchObject({ role: "out", kind: "ai" });
    const input = s.run.mock.calls.at(-1)![0];
    expect(input.text).toBe("como marco horário?");
    expect(input.ctx).toEqual({ phone: PHONE, sender: OWNER, tenantId: "t1", verified: false });
    expect(input.history.at(-1)).toEqual({ role: "out", text: expect.any(String) });
  });

  it("template escolhido pelo modelo sai renderizado", async () => {
    const s = withSupport({ kind: "template", id: "teste_gratis", fields: {} });
    await warm(s);
    await handleBolha(inbound("quero testar"), s.deps);
    expect(s.sent()).toEqual([toText({ kind: "template", id: "teste_gratis", fields: {} })]);
  });

  it.each(["fallback_humano", "codigo_bloqueado"] as const)(
    "%s promete chamar alguém: avisa a equipe sem silenciar a conversa",
    async (id) => {
      const s = withSupport({ kind: "reply", text: "Oi!" });
      await warm(s);
      s.run.mockResolvedValue({ output: { kind: "template", id, fields: {} } });
      await handleBolha(inbound("oie"), s.deps);
      expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "oie", "falha");
      expect(s.contacts.get(PHONE)!.humanUntil).toBeFalsy();
    },
  );

  it("handoff avisa a equipe com o resumo e silencia por 12 h", async () => {
    const s = withSupport({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.run.mockResolvedValue({ output: { kind: "handoff", reason: "cancelamento", summary: "Quer cancelar o plano" } });
    await handleBolha(inbound("quero cancelar"), s.deps);
    expect(s.sent()).toEqual([renderTemplate("passei_para_equipe", {})]);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "Quer cancelar o plano", "cancelamento");
  });

  it("handoff com o motivo novo complicou passa o motivo ao aviso", async () => {
    const s = withSupport({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.run.mockResolvedValue({ output: { kind: "handoff", reason: "complicou", summary: "Irritada" } });
    await handleBolha(inbound("já é a terceira vez!"), s.deps);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "Irritada", "complicou");
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(NOW.getTime() + 30 * 60_000));
  });

  it("passou para a equipe e ninguém respondeu: calada por 30 min, depois volta a responder", async () => {
    const s = withSupport({ kind: "handoff", reason: "nao_sei", summary: "Quer o link" });
    await warm(s);
    await handleBolha(inbound("quero"), s.deps);
    s.run.mockResolvedValue({ output: { kind: "reply", text: "Boa noite! Como posso ajudar?" } });

    const at = (min: number) => ({ ...s.deps, now: () => new Date(NOW.getTime() + min * 60_000) });
    expect((await handleBolha(inbound("oi?"), at(29))).reason).toBe("human");
    expect((await handleBolha(inbound("oie boa noite"), at(31))).reason).toBe("support");
    expect(s.sent().at(-1)).toBe("Boa noite! Como posso ajudar?");
  });

  it("dois estúdios sem escolha salva: tenantId nulo; com escolha salva: usa a escolha", async () => {
    const two: Sender = { kind: "owner", tenants: [{ id: "t1", name: "Bella" }, { id: "t2", name: "Lu" }] };
    const s = withSupport({ kind: "reply", text: "ok" }, { sender: two });
    await warm(s);
    expect(s.run.mock.calls.at(-1)![0].ctx.tenantId).toBeNull();
    s.contact.mockResolvedValue({ tenantId: "t2", verified: false });
    await handleBolha(inbound("é do Lu"), s.deps);
    expect(s.run.mock.calls.at(-1)![0].ctx.tenantId).toBe("t2");
  });

  it("estúdio salvo que não é da pessoa é ignorado; desconhecido só usa o salvo se verificou o e-mail", async () => {
    const s = withSupport({ kind: "reply", text: "ok" }, { link: { tenantId: "outro", verified: false } });
    await warm(s);
    expect(s.run.mock.calls.at(-1)![0].ctx.tenantId).toBe("t1");
    const unknown: Sender = { kind: "unknown", tenants: [] };
    s.identify.mockResolvedValue(unknown);
    await handleBolha(inbound("oi"), s.deps);
    expect(s.run.mock.calls.at(-1)![0].ctx.tenantId).toBeNull();
    s.contact.mockResolvedValue({ tenantId: "t9", verified: true });
    await handleBolha(inbound("oi de novo"), s.deps);
    expect(s.run.mock.calls.at(-1)![0].ctx).toMatchObject({ tenantId: "t9", verified: true });
  });

  it("PARAR, atendimento humano, mídia e limite continuam antes do agente", async () => {
    const s = withSupport({ kind: "reply", text: "ok" });
    await warm(s);
    s.run.mockClear();
    s.contacts.get(PHONE)!.humanUntil = new Date(NOW.getTime() + 60_000);
    expect((await handleBolha(inbound("alguém?"), s.deps)).reason).toBe("human");
    s.contacts.get(PHONE)!.humanUntil = null;
    expect((await handleBolha(inbound("[áudio]", { media: true }), s.deps)).reason).toBe("media");
    s.deps.limits = { perPhone: 1, global: 2000 };
    expect((await handleBolha(inbound("e aí?"), s.deps)).reason).toBe("limit");
    expect((await handleBolha(inbound("parar"), s.deps)).reason).toBe("command");
    expect(s.run).not.toHaveBeenCalled();
  });
});
