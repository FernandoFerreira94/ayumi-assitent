import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";
import { handleBolha, type BolhaDeps, type SupportDeps } from "@/features/bolha/handle";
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
import type { PhoneTicket, TicketPort } from "@/features/chamados/whatsapp";
import {
  alreadyOpenText,
  customerUpdateText,
  joinedText,
  noticeText,
  onlyInSystemText,
  openedText,
  teamText,
  ticketLink,
} from "@/features/chamados/texts";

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
    notifyTicket: vi.fn().mockResolvedValue(undefined),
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
    expect(input.ctx).toEqual({ phone: PHONE, sender: OWNER, tenantId: "t1", verified: false, tickets: [] });
    expect(input.messageId).toMatch(/^M/);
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
    s.run.mockResolvedValue({ output: { kind: "handoff", reason: "cancelamento", summary: "Quer cancelar o plano", title: null, ticket: null } });
    await handleBolha(inbound("quero cancelar"), s.deps);
    expect(s.sent()).toEqual([renderTemplate("passei_para_equipe", {})]);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "Quer cancelar o plano", "cancelamento");
  });

  it("handoff com o motivo novo complicou passa o motivo ao aviso", async () => {
    const s = withSupport({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.run.mockResolvedValue({ output: { kind: "handoff", reason: "complicou", summary: "Irritada", title: null, ticket: null } });
    await handleBolha(inbound("já é a terceira vez!"), s.deps);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "Irritada", "complicou");
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(new Date(NOW.getTime() + 30 * 60_000));
  });

  it("passou para a equipe e ninguém respondeu: calada por 30 min, depois volta a responder", async () => {
    const s = withSupport({ kind: "handoff", reason: "nao_sei", summary: "Quer o link", title: null, ticket: null });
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

describe("handleBolha com chamados", () => {
  beforeEach(() => {
    n = 0;
  });

  const OWNER: Sender = { kind: "owner", tenants: [{ id: "t1", name: "Bella" }] };
  const HALF_HOUR = new Date(NOW.getTime() + 30 * 60_000);
  const handoffOutput = (reason: "bug" | "reclamacao"): AgentOutput => ({
    kind: "handoff",
    reason,
    summary: "Lembrete não sai",
    title: "lembrete não está saindo",
    ticket: null,
  });

  function withTickets(output: AgentOutput = { kind: "reply", text: "ok" }, opts: { ai?: boolean } = {}) {
    const s = setup();
    const tickets = {
      forPhone: vi.fn<TicketPort["forPhone"]>().mockResolvedValue([]),
      open: vi.fn<TicketPort["open"]>().mockResolvedValue({ number: 1042, title: "lembrete não está saindo", joined: false, inApp: false }),
      update: vi.fn<TicketPort["update"]>().mockResolvedValue("ok"),
      answerWaiting: vi.fn<TicketPort["answerWaiting"]>().mockResolvedValue(null),
      ownerSpoke: vi.fn<TicketPort["ownerSpoke"]>().mockResolvedValue(undefined),
    };
    const run = vi.fn<SupportDeps["run"]>().mockResolvedValue({ output });
    s.deps.tickets = tickets;
    if (opts.ai !== false) {
      s.deps.support = { run, identify: vi.fn().mockResolvedValue(OWNER), contact: vi.fn().mockResolvedValue({ tenantId: null, verified: false }) };
    }
    const notifyTicket = vi.mocked(s.deps.notifyTicket);
    return { ...s, tickets, run, notifyTicket };
  }

  it("bug abre o chamado, responde o número e não cala", async () => {
    const s = withTickets(handoffOutput("bug"));
    await warm(s);
    s.tickets.open.mockClear();
    s.notifyTicket.mockClear();
    s.contacts.get(PHONE)!.humanUntil = null;
    await handleBolha(inbound("o lembrete não sai"), s.deps);
    expect(s.tickets.open).toHaveBeenCalledWith(
      {
        phone: PHONE,
        tenantId: "t1",
        reason: "bug",
        title: "lembrete não está saindo",
        summary: "Lembrete não sai",
        hinted: null,
        text: "o lembrete não sai",
        externalId: "M2",
      },
      NOW,
    );
    expect(s.sent()).toEqual([openedText(1042, "lembrete não está saindo", false)]);
    expect(s.notifyTicket).toHaveBeenCalledWith(1042, "novo", "bug");
    expect(s.notifyHuman).not.toHaveBeenCalled();
    expect(s.contacts.get(PHONE)!.humanUntil).toBeNull();
  });

  it("reclamacao abre e cala 30 min; juntado avisa como resposta", async () => {
    const s = withTickets({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.run.mockResolvedValue({ output: handoffOutput("reclamacao") });
    s.tickets.open.mockResolvedValue({ number: 1042, title: "x", joined: true, inApp: false });
    await handleBolha(inbound("ninguém resolve"), s.deps);
    expect(s.sent()).toEqual([joinedText(1042)]);
    expect(s.notifyTicket).toHaveBeenCalledWith(1042, "resposta", "reclamacao");
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(HALF_HOUR);
  });

  it("o estúdio que o agente descobriu nesta mensagem vai para o chamado", async () => {
    const s = withTickets({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.run.mockResolvedValue({ output: handoffOutput("bug"), run: { tenantId: "t9" } });
    await handleBolha(inbound("é do outro"), s.deps);
    expect(s.tickets.open.mock.calls[0]![0].tenantId).toBe("t9");
  });

  it.each(["ATENDENTE", "6"])("%s abre com o título padrão e cala", async (t) => {
    const s = withTickets();
    await warm(s);
    await handleBolha(inbound(t), s.deps);
    expect(s.tickets.open.mock.calls[0]![0]).toMatchObject({ reason: "pediu_pessoa", title: null, tenantId: "t1", hinted: null });
    expect(s.sent()).toEqual([openedText(1042, "lembrete não está saindo", false)]);
    expect(s.notifyTicket).toHaveBeenCalledWith(1042, "novo", "pediu_pessoa");
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(HALF_HOUR);
  });

  it("código bloqueado abre 'Confirmar a conta' sem calar", async () => {
    const s = withTickets({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.run.mockResolvedValue({ output: { kind: "template", id: "codigo_bloqueado", fields: {} } });
    await handleBolha(inbound("123456"), s.deps);
    expect(s.tickets.open.mock.calls[0]![0]).toMatchObject({ reason: "nao_sei", title: "Confirmar a conta" });
    expect(s.notifyTicket).toHaveBeenCalledWith(1042, "novo", "nao_sei");
    expect(s.contacts.get(PHONE)!.humanUntil).toBeNull();
  });

  it("falha ao abrir: nenhum número, texto de sempre e aviso de sempre", async () => {
    const s = withTickets({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.tickets.open.mockRejectedValue(new Error("db fora"));
    await handleBolha(inbound("atendente"), s.deps);
    expect(s.sent()).toEqual([renderTemplate("passei_para_equipe", {})]);
    expect(s.sent().join()).not.toContain("#");
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "atendente", "pediu_pessoa");
    expect(s.notifyTicket).not.toHaveBeenCalled();
  });

  it("IA desligada não abre chamado", async () => {
    const s = withTickets(undefined, { ai: false });
    await warm(s);
    await handleBolha(inbound("atendente"), s.deps);
    expect(s.tickets.open).not.toHaveBeenCalled();
    expect(s.sent()).toEqual([HANDOFF_TEXT]);
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(HALF_HOUR);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "atendente", "pediu_pessoa");
  });

  it("fallback_humano não abre chamado", async () => {
    const s = withTickets({ kind: "template", id: "fallback_humano", fields: {} });
    await warm(s);
    await handleBolha(inbound("oie"), s.deps);
    expect(s.tickets.open).not.toHaveBeenCalled();
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "oie", "falha");
  });

  it("mensagem repetida não abre nem avisa de novo", async () => {
    const s = withTickets(handoffOutput("bug"));
    const m = inbound("o lembrete não sai");
    await handleBolha(m, s.deps);
    expect(await handleBolha(m, s.deps)).toEqual({ handled: false, reason: "dup" });
    expect(s.tickets.open).toHaveBeenCalledTimes(1);
    expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
    expect(s.notifyTicket).toHaveBeenCalledTimes(1);
    expect(s.sendText).toHaveBeenCalledTimes(1);
  });

  it("resposta a um 'Esperando você' nas 12 h do dono entra no chamado, sem IA e com um aviso só", async () => {
    const s = withTickets();
    await warm(s);
    await handleBolha(inbound("Me manda um print?", { fromMe: true }), s.deps);
    s.sendText.mockClear();
    s.run.mockClear();
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    expect((await handleBolha(inbound("é na agenda"), s.deps)).reason).toBe("human");
    expect(s.tickets.answerWaiting).toHaveBeenCalledWith(PHONE, { text: "é na agenda", externalId: "M3" }, NOW, undefined);
    expect(s.run).not.toHaveBeenCalled();
    expect(s.sendText).not.toHaveBeenCalled();
    expect(s.notifyHuman).not.toHaveBeenCalled();
    expect(s.notifyTicket.mock.calls).toEqual([[1042, "resposta", null]]);
  });

  it("calada e sem chamado esperando: aviso 'esperando' como antes", async () => {
    const s = withTickets();
    await warm(s);
    s.contacts.get(PHONE)!.humanUntil = HALF_HOUR;
    await handleBolha(inbound("alô?"), s.deps);
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "alô?", "esperando");
  });

  it("foto num 'Esperando você' grava o aviso de arquivo e confirma", async () => {
    const s = withTickets();
    await warm(s);
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    expect((await handleBolha(inbound("[foto]", { media: true }), s.deps)).reason).toBe("media");
    // Texto vazio: a porta grava "[mandou uma foto, áudio ou arquivo]"
    expect(s.tickets.answerWaiting.mock.calls[0]![1].text).toBe("");
    expect(s.sent()).toEqual([customerUpdateText(1042, "respondeu")]);
  });

  it.each([
    ["limite do dia", true, "limit"],
    ["IA desligada", false, "ticket"],
  ] as const)("%s: a resposta entra no chamado sem modelo", async (_, ai, reason) => {
    const s = withTickets(undefined, { ai });
    await warm(s);
    s.run.mockClear();
    s.ask.mockClear();
    if (ai) s.deps.limits = { perPhone: 0, global: 2000 };
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    expect((await handleBolha(inbound("é na agenda"), s.deps)).reason).toBe(reason);
    expect(s.sent()).toEqual([customerUpdateText(1042, "respondeu")]);
    expect(s.run).not.toHaveBeenCalled();
    expect(s.ask).not.toHaveBeenCalled();
  });

  it("dono pelo celular grava no chamado", async () => {
    const s = withTickets();
    await handleBolha(inbound("Já vejo isso", { fromMe: true }), s.deps);
    expect(s.tickets.ownerSpoke).toHaveBeenCalledWith(PHONE, { text: "Já vejo isso", externalId: "M1" }, NOW);
  });

  it.each([
    ["responder", "in_progress", "resposta"],
    ["responder", "resolved", "reaberto"],
    ["reabrir", "resolved", "reaberto"],
    ["confirmar", "resolved", null],
  ] as const)("agente fez %s num chamado %s: aviso %s", async (action, status, what) => {
    const s = withTickets();
    await warm(s);
    const ticket: PhoneTicket = { number: 1042, title: "x", status, reason: "bug", resolvedAt: null, createdAt: NOW, canReopen: true, inApp: false };
    s.tickets.forPhone.mockResolvedValue([ticket]);
    s.run.mockResolvedValue({ output: { kind: "reply", text: "ok" }, updated: { number: 1042, action } });
    s.notifyTicket.mockClear();
    await handleBolha(inbound("resposta"), s.deps);
    expect(s.run.mock.calls.at(-1)![0].ctx.tickets).toEqual([ticket]);
    expect(s.notifyTicket.mock.calls).toEqual(what ? [[1042, what, "bug"]] : []);
  });

  const mine = (status: PhoneTicket["status"]): PhoneTicket => ({
    number: 1042,
    title: "x",
    status,
    reason: "bug",
    resolvedAt: null,
    createdAt: NOW,
    canReopen: true,
    inApp: false,
  });
  const money = (ticket: number | null): AgentOutput => ({ kind: "handoff", reason: "dinheiro", summary: "Cobrada duas vezes", title: "cobrança em dobro", ticket });

  /** O agente gravou a mensagem no #1042 e, na mesma resposta, passou algo à equipe. */
  async function updateAndHandoff(action: "confirmar" | "responder", ticket: number | null) {
    const s = withTickets();
    await warm(s);
    s.tickets.forPhone.mockResolvedValue([mine(action === "confirmar" ? "resolved" : "in_progress")]);
    s.run.mockResolvedValue({ output: money(ticket), updated: { number: 1042, action } });
    // Como no banco: o id já gravado pelo `update` devolve o mesmo chamado
    s.tickets.open.mockImplementation(async (i) =>
      i.externalId === "M2" ? { number: 1042, title: "x", joined: true, inApp: false } : { number: 1043, title: "cobrança em dobro", joined: false, inApp: false },
    );
    s.notifyTicket.mockClear();
    await handleBolha(inbound("deu certo! mas fui cobrada duas vezes"), s.deps);
    return s;
  }

  it.each([null, 1042])("confirmar + handoff (chamado %s) abre outro chamado e mostra o número", async (hinted) => {
    const s = await updateAndHandoff("confirmar", hinted);
    expect(s.tickets.open.mock.calls[0]![0].externalId).toBe("M2:handoff");
    expect(s.sent()).toEqual([openedText(1043, "cobrança em dobro", false)]);
    expect(s.notifyTicket.mock.calls).toEqual([[1043, "novo", "dinheiro"]]);
  });

  it("responder num chamado + handoff de outro assunto: os dois avisos", async () => {
    const s = await updateAndHandoff("responder", null);
    expect(s.sent()).toEqual([openedText(1043, "cobrança em dobro", false)]);
    expect(s.notifyTicket.mock.calls).toEqual([
      [1043, "novo", "dinheiro"],
      [1042, "resposta", "bug"],
    ]);
  });

  it("responder + handoff do mesmo chamado: um registro e um aviso", async () => {
    const s = await updateAndHandoff("responder", 1042);
    expect(s.tickets.open.mock.calls[0]![0].externalId).toBe("M2");
    expect(s.sent()).toEqual([joinedText(1042)]);
    expect(s.notifyTicket.mock.calls).toEqual([[1042, "resposta", "dinheiro"]]);
  });

  it("com id próprio, `open` sabe qual mensagem já está gravada", async () => {
    const s = await updateAndHandoff("responder", null);
    expect(s.tickets.open.mock.calls[0]![0]).toMatchObject({ externalId: "M2:handoff", storedAs: "M2" });
  });

  it("falha ao abrir: a equipe é avisada antes do envio, que pode falhar", async () => {
    const s = withTickets(handoffOutput("bug"));
    s.tickets.open.mockRejectedValue(new Error("db fora"));
    s.sendText.mockRejectedValue(new Error("evolution fora"));
    await expect(handleBolha(inbound("o lembrete não sai"), s.deps)).rejects.toThrow("evolution fora");
    expect(s.notifyHuman).toHaveBeenCalledWith(PHONE, "Lembrete não sai", "bug");
  });

  it("falha ao abrir e no aviso: a pessoa recebe a resposta mesmo assim", async () => {
    const s = withTickets(handoffOutput("bug"));
    s.tickets.open.mockRejectedValue(new Error("db fora"));
    s.notifyHuman.mockRejectedValue(new Error("ntfy fora"));
    await handleBolha(inbound("o lembrete não sai"), s.deps);
    expect(s.sendText).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["do chamado", false],
    ["sem chamado", true],
  ] as const)("aviso %s pendurado não segura a resposta além de 5 s", async (_, openFails) => {
    vi.useFakeTimers();
    try {
      const s = withTickets(handoffOutput("bug"));
      if (openFails) s.tickets.open.mockRejectedValue(new Error("db fora"));
      const hang = () => new Promise<void>(() => {});
      s.notifyTicket.mockImplementation(hang);
      s.notifyHuman.mockImplementation(hang);
      const done = handleBolha(inbound("o lembrete não sai"), s.deps);
      await vi.advanceTimersByTimeAsync(4_000);
      expect(s.sendText).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(s.sendText).toHaveBeenCalledTimes(1);
      await done;
    } finally {
      vi.useRealTimers();
    }
  });

  it("o segundo assunto entrou no mesmo chamado: um aviso só", async () => {
    const s = withTickets();
    await warm(s);
    s.tickets.forPhone.mockResolvedValue([mine("in_progress")]);
    s.run.mockResolvedValue({ output: money(null), updated: { number: 1042, action: "responder" } });
    s.tickets.open.mockResolvedValue({ number: 1042, title: "x", joined: true, inApp: false });
    s.notifyTicket.mockClear();
    await handleBolha(inbound("e tem mais"), s.deps);
    expect(s.notifyTicket.mock.calls).toEqual([[1042, "resposta", "dinheiro"]]);
  });

  it("fallback_humano com chamado esperando: entra nele, avisa pelo número e confirma", async () => {
    const s = withTickets();
    await warm(s);
    s.run.mockResolvedValue({ output: { kind: "template", id: "fallback_humano", fields: {} } });
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    s.notifyTicket.mockClear();
    await handleBolha(inbound("é na agenda"), s.deps);
    expect(s.tickets.answerWaiting).toHaveBeenCalledWith(PHONE, { text: "é na agenda", externalId: "M2" }, NOW, undefined);
    expect(s.sent()).toEqual([customerUpdateText(1042, "respondeu")]);
    expect(s.msgs.at(-1)).toMatchObject({ kind: "ai" });
    expect(s.notifyTicket.mock.calls).toEqual([[1042, "resposta", null]]);
    expect(s.notifyHuman).not.toHaveBeenCalled();
    expect(s.tickets.open).not.toHaveBeenCalled();
  });

  it("fallback_humano depois de gravar no chamado: não grava nem avisa de novo", async () => {
    const s = withTickets();
    await warm(s);
    s.run.mockResolvedValue({ output: { kind: "template", id: "fallback_humano", fields: {} }, updated: { number: 1042, action: "responder" } });
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    s.notifyTicket.mockClear();
    await handleBolha(inbound("é na agenda"), s.deps);
    expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
    expect(s.notifyTicket).toHaveBeenCalledTimes(1);
  });

  it("envio falhou depois de abrir: a equipe já foi avisada", async () => {
    const s = withTickets(handoffOutput("bug"));
    s.sendText.mockRejectedValue(new Error("evolution fora"));
    await expect(handleBolha(inbound("o lembrete não sai"), s.deps)).rejects.toThrow("evolution fora");
    expect(s.notifyTicket).toHaveBeenCalledWith(1042, "novo", "bug");
  });

  it("aviso falhou: a pessoa recebe o número mesmo assim", async () => {
    const s = withTickets(handoffOutput("reclamacao"));
    s.notifyTicket.mockRejectedValue(new Error("ntfy fora"));
    await handleBolha(inbound("ninguém resolve"), s.deps);
    expect(s.sent()[0]).toContain("#1042");
    expect(s.contacts.get(PHONE)!.humanUntil).toEqual(HALF_HOUR);
  });

  it("código bloqueado com chamado diz por que antes do número", async () => {
    const s = withTickets({ kind: "template", id: "codigo_bloqueado", fields: {} });
    await warm(s);
    s.sendText.mockClear();
    await handleBolha(inbound("123456"), s.deps);
    expect(s.sent()).toEqual([`Por segurança, bloqueei novas tentativas por enquanto. ${openedText(1042, "lembrete não está saindo", false)}`]);
  });

  it("código bloqueado sem chamado (banco fora) mantém o template", async () => {
    const s = withTickets({ kind: "reply", text: "Oi!" });
    await warm(s);
    s.run.mockResolvedValue({ output: { kind: "template", id: "codigo_bloqueado", fields: {} } });
    s.tickets.open.mockRejectedValue(new Error("db fora"));
    await handleBolha(inbound("123456"), s.deps);
    expect(s.sent()).toEqual([renderTemplate("codigo_bloqueado", {})]);
  });

  it("'a tela não mostra o botão' respondendo à equipe entra no chamado, com a IA ligada ou não, sem vídeo", async () => {
    const off = withTickets(undefined, { ai: false });
    await warm(off);
    off.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    expect((await handleBolha(inbound("a tela não mostra o botão"), off.deps)).reason).toBe("ticket");
    const on = await asked({ kind: "reply", text: "Anotado!" });
    await handleBolha(inbound("a tela não mostra o botão"), on.deps);
    expect(on.tickets.answerWaiting).toHaveBeenCalledTimes(1);
    for (const s of [off, on]) expect(s.sendVideo).not.toHaveBeenCalled();
  });

  it.each(["2"])(
    "'%s' respondendo a um 'Esperando você' entra no chamado, não vira vídeo nem menu",
    async (t) => {
      for (const ai of [true, false]) {
        const s = withTickets(undefined, { ai });
        await warm(s);
        s.run.mockClear();
        s.sendText.mockClear();
        s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
        expect((await handleBolha(inbound(t), s.deps)).reason).toBe("ticket");
        expect(s.sent()).toEqual([customerUpdateText(1042, "respondeu")]);
        expect(s.sendVideo).not.toHaveBeenCalled();
        expect(s.run).not.toHaveBeenCalled();
        expect(s.notifyTicket).toHaveBeenCalledWith(1042, "resposta", null);
      }
    },
  );

  it.each(["menu", "Opções", "tem vídeo?", "manda o vídeo da agenda automática"])(
    "'%s' é pedido, não resposta: nem o esperando nem o encerrado recebem",
    async (t) => {
      for (const ai of [true, false]) {
        const s = withTickets(undefined, { ai });
        await warm(s);
        s.tickets.answerWaiting.mockClear();
        s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
        expect((await handleBolha(inbound(t), s.deps)).reason).toBe("command");
        expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
        expect(s.notifyTicket).not.toHaveBeenCalled();
      }
    },
  );

  it("IA desligada: 'me mostra' pode ser a resposta à equipe", async () => {
    const s = withTickets(undefined, { ai: false });
    await warm(s);
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    expect((await handleBolha(inbound("me mostra"), s.deps)).reason).toBe("ticket");
  });

  it.each(["me manda um vídeo", "4"])("IA ligada: '%s', 'qual vídeo?' e 'agenda automática' manda o vídeo", async (first) => {
    const s = withTickets();
    await warm(s);
    await handleBolha(inbound(first), s.deps);
    expect(s.sent().at(-1)).toContain(ASK_WHICH_VIDEO);
    s.run.mockClear();
    // Mesmo com a equipe esperando: esta resposta é à pergunta da Bubbly
    s.tickets.answerWaiting.mockClear();
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    await handleBolha(inbound("agenda automática"), s.deps);
    expect(s.sendVideo).toHaveBeenCalledTimes(1);
    expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
    expect(s.run).not.toHaveBeenCalled();
  });

  it.each(["atendente", "6"])("'%s' com chamado esperando ainda chama uma pessoa", async (t) => {
    const s = withTickets();
    await warm(s);
    s.tickets.open.mockClear();
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    await handleBolha(inbound(t), s.deps);
    expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
    expect(s.tickets.open).toHaveBeenCalledTimes(1);
  });

  it.each(["a tela não mostra nada", "o app não quer mostrar a agenda"])(
    "IA ligada: '%s' é problema, vai para o agente e não vira vídeo",
    async (t) => {
      const s = withTickets();
      await warm(s);
      s.sendText.mockClear();
      s.run.mockClear();
      expect((await handleBolha(inbound(t), s.deps)).reason).toBe("support");
      expect(s.run).toHaveBeenCalledTimes(1);
      expect(s.sendVideo).not.toHaveBeenCalled();
      expect(s.sent()).toEqual(["ok"]);
    },
  );

  it("IA ligada: pedido explícito de vídeo segue no comando; IA desligada, 'mostra' também", async () => {
    const on = withTickets();
    await warm(on);
    expect((await handleBolha(inbound("manda o vídeo da agenda automática"), on.deps)).reason).toBe("command");
    const off = withTickets(undefined, { ai: false });
    await warm(off);
    expect((await handleBolha(inbound("me mostra"), off.deps)).reason).toBe("command");
  });

  const waitingTicket = (reason: PhoneTicket["reason"] = "bug"): PhoneTicket => ({
    ...mine("waiting"),
    reason,
    canReopen: false,
  });

  /** A última coisa que a pessoa recebeu foi o "Pedir informação" do #1042. */
  async function asked(output: AgentOutput, reason: PhoneTicket["reason"] = "bug") {
    const s = withTickets();
    await warm(s);
    s.tickets.forPhone.mockResolvedValue([waitingTicket(reason)]);
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
    s.run.mockResolvedValue({ output });
    await s.deps.store.saveOutgoing({ phone: PHONE, text: teamText("ask", 1042, "Qual tela?"), kind: "notice" }, NOW);
    s.tickets.open.mockClear();
    s.notifyTicket.mockClear();
    s.sendText.mockClear();
    return s;
  }

  /** A última coisa que a pessoa recebeu foi a resposta do #1042 que pergunta se deu certo. */
  async function checked(opts: { ai?: boolean } = {}) {
    const s = withTickets(undefined, opts);
    await warm(s);
    s.tickets.forPhone.mockResolvedValue([waitingTicket()]);
    s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: true, inApp: false });
    await s.deps.store.saveOutgoing({ phone: PHONE, text: teamText("check", 1042, "Reconecte."), kind: "notice" }, NOW);
    s.run.mockClear();
    s.notifyTicket.mockClear();
    s.notifyHuman.mockClear();
    s.sendText.mockClear();
    return s;
  }

  it.each([true, false])("IA ligada=%s: 'deu certo' encerra sem chamar o modelo nem avisar a equipe", async (ai) => {
    const s = await checked({ ai });
    const ask = vi.spyOn(s.deps, "ask");
    expect((await handleBolha(inbound("Deu certo 💜"), s.deps)).reason).toBe("ticket");
    expect(s.tickets.answerWaiting).toHaveBeenCalledWith(PHONE, { text: "Deu certo 💜", externalId: "M2" }, NOW, 1042);
    expect(s.sent()).toEqual([customerUpdateText(1042, "confirmou")]);
    expect(s.run).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    expect(s.notifyTicket).not.toHaveBeenCalled();
  });

  it("pessoa em silêncio: 'deu certo' encerra, sem resposta e sem aviso", async () => {
    const s = await checked();
    s.contacts.get(PHONE)!.humanUntil = HALF_HOUR;
    expect((await handleBolha(inbound("funcionou"), s.deps)).reason).toBe("human");
    expect(s.tickets.answerWaiting).toHaveBeenCalledTimes(1);
    expect(s.run).not.toHaveBeenCalled();
    expect(s.sendText).not.toHaveBeenCalled();
    expect(s.notifyTicket).not.toHaveBeenCalled();
    expect(s.notifyHuman).not.toHaveBeenCalled();
  });

  it("'deu certo' com o limite do dia estourado ainda encerra", async () => {
    const s = await checked();
    s.deps.limits = { perPhone: 0, global: 0 };
    await handleBolha(inbound("sim"), s.deps);
    expect(s.sent()).toEqual([customerUpdateText(1042, "confirmou")]);
  });

  it.each(["não deu certo", "Sim, mas agora não aparece o nome"])(
    "'%s' segue para o agente e grava como resposta",
    async (text) => {
      const s = await checked();
      s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: false });
      await handleBolha(inbound(text), s.deps);
      expect(s.run).toHaveBeenCalledTimes(1);
      expect(s.tickets.answerWaiting).toHaveBeenCalledWith(PHONE, { text, externalId: "M2" }, NOW, 1042);
      expect(s.notifyTicket.mock.calls).toEqual([[1042, "resposta", null]]);
      expect(s.sent()).toEqual(["ok"]);
    },
  );

  it("o agente só respondeu à pergunta da equipe: o código grava no chamado e avisa; a resposta sai", async () => {
    const s = await asked({ kind: "reply", text: "Obrigada!" });
    await handleBolha(inbound("é na agenda"), s.deps);
    // Só no chamado da pergunta que ela recebeu, nunca no de outra pergunta mais nova
    expect(s.tickets.answerWaiting).toHaveBeenCalledWith(PHONE, { text: "é na agenda", externalId: "M2" }, NOW, 1042);
    expect(s.notifyTicket.mock.calls).toEqual([[1042, "resposta", null]]);
    expect(s.sent()).toEqual(["Obrigada!"]);
  });

  it("modelo fora do ar: a resposta também vai só para o chamado da pergunta", async () => {
    const s = await asked({ kind: "template", id: "fallback_humano", fields: {} });
    await handleBolha(inbound("é na agenda"), s.deps);
    expect(s.tickets.answerWaiting.mock.calls.map((c) => c[3])).toEqual([1042]);
    expect(s.sent()).toEqual([customerUpdateText(1042, "respondeu")]);
  });

  it("sem a pergunta como última mensagem, a rede não grava", async () => {
    const s = await asked({ kind: "reply", text: "ok" });
    await s.deps.store.saveOutgoing({ phone: PHONE, text: "Posso ajudar em algo mais?", kind: "ai" }, NOW);
    await handleBolha(inbound("é na agenda"), s.deps);
    expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
  });

  it("o agente já gravou num chamado: a rede não repete", async () => {
    const s = await asked({ kind: "reply", text: "ok" });
    s.run.mockResolvedValue({ output: { kind: "reply", text: "ok" }, updated: { number: 1042, action: "responder" } });
    await handleBolha(inbound("é na agenda"), s.deps);
    expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
  });

  const handed = (reason: "nao_sei" | "bug" | "dinheiro"): AgentOutput => ({
    kind: "handoff",
    reason,
    summary: "r",
    title: "t",
    ticket: null,
  });

  it.each([
    ["nao_sei", "dinheiro", 1042],
    ["bug", "bug", 1042],
    ["bug", null, 1042],
    ["dinheiro", "bug", null],
    ["bug", "dinheiro", null],
  ] as const)("passou à equipe (%s) respondendo a um chamado de %s: chamado %s", async (reason, of, hinted) => {
    const s = await asked(handed(reason), of);
    await handleBolha(inbound("é na agenda"), s.deps);
    expect(s.tickets.open.mock.calls[0]![0].hinted).toBe(hinted);
  });

  it("dois salões sem escolha: o chamado abre sabendo disso", async () => {
    const s = withTickets(handoffOutput("bug"));
    const two: Sender = { kind: "owner", tenants: [{ id: "t1", name: "Bella" }, { id: "t2", name: "Lu" }] };
    s.deps.support!.identify = vi.fn().mockResolvedValue(two);
    await handleBolha(inbound("o lembrete não sai"), s.deps);
    await handleBolha(inbound("atendente"), s.deps);
    for (const [input] of s.tickets.open.mock.calls) expect(input).toMatchObject({ tenantId: null, severalSalons: true });
    expect(s.tickets.open).toHaveBeenCalledTimes(2);
  });

  describe("chamado respondido no sistema", () => {
    const inAppTicket: PhoneTicket = { ...waitingTicket(), inApp: true };

    /** O último envio foi o aviso "precisa de uma resposta" do #1042. */
    async function noticed(output: AgentOutput = { kind: "reply", text: "Obrigada!" }, opts: { ai?: boolean } = {}) {
      const s = withTickets(output, opts);
      await warm(s);
      s.contacts.get(PHONE)!.humanUntil = null;
      s.tickets.forPhone.mockResolvedValue([inAppTicket]);
      s.tickets.answerWaiting.mockResolvedValue({ number: 1042, confirmed: false, inApp: true });
      await s.deps.store.saveOutgoing({ phone: PHONE, text: noticeText("ask", 1042), kind: "notice" }, NOW);
      s.run.mockClear();
      s.tickets.open.mockClear();
      s.tickets.answerWaiting.mockClear();
      s.notifyTicket.mockClear();
      s.notifyHuman.mockClear();
      s.sendText.mockClear();
      return s;
    }

    it("o agente só respondeu: o link vai junto, sem gravar nem avisar", async () => {
      const s = await noticed();
      await handleBolha(inbound("foi com a Ana"), s.deps);
      expect(s.sent()).toEqual([`Obrigada!\n\n${onlyInSystemText(1042)}`]);
      expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
      expect(s.notifyTicket).not.toHaveBeenCalled();
    });

    /** Dois esperando: o lembrete mais recente é do #1041, mas a ordem dos chamados devolve o #1042. */
    async function remindedOfOlder(opts: { ai?: boolean }, older: { number: number; inApp: boolean } | null) {
      const s = await noticed(undefined, opts);
      s.tickets.answerWaiting.mockImplementation(async (_phone, _m, _now, only) => {
        if (only === undefined) return { number: 1042, confirmed: false, inApp: true };
        return older && { ...older, confirmed: false };
      });
      await s.deps.store.saveOutgoing({ phone: PHONE, text: noticeText("nudge", 1041), kind: "notice" }, NOW);
      return s;
    }

    it.each([
      ["IA desligada", false, {}],
      ["foto", true, { media: true }],
      ["limite do dia", true, {}],
    ] as const)("%s, respondendo ao lembrete do mais antigo: sai o link dele", async (name, ai, extra) => {
      const s = await remindedOfOlder({ ai }, { number: 1041, inApp: true });
      if (name === "limite do dia") s.deps.limits = { perPhone: 0, global: 2000 };
      await handleBolha(inbound("foi com a Ana", extra), s.deps);
      expect(s.sent()).toEqual([onlyInSystemText(1041)]);
      expect(s.notifyTicket).not.toHaveBeenCalled();
    });

    it("o do lembrete não espera mais: segue a resposta de sempre, sem link", async () => {
      const s = await remindedOfOlder({ ai: false }, null);
      await handleBolha(inbound("foi com a Ana"), s.deps);
      expect(s.sent().join()).not.toContain("chamado=");
    });

    it("o agente já mandou o link: sai uma vez só", async () => {
      const text = `Responda lá: ${ticketLink(1042)}`;
      const s = await noticed({ kind: "reply", text });
      await handleBolha(inbound("foi com a Ana"), s.deps);
      expect(s.sent()).toEqual([text]);
    });

    it("assunto novo depois da resposta da Bubbly segue normal, sem repetir o link", async () => {
      const s = await noticed();
      await handleBolha(inbound("foi com a Ana"), s.deps);
      s.sendText.mockClear();
      await handleBolha(inbound("outra coisa"), s.deps);
      expect(s.sent()).toEqual(["Obrigada!"]);
    });

    it("a ferramenta recusou (so_no_sistema): sai só o texto do link", async () => {
      const s = await noticed();
      s.run.mockResolvedValue({ output: { kind: "reply", text: "Anotado!" }, onlyInSystem: 1042 });
      await handleBolha(inbound("foi com a Ana"), s.deps);
      expect(s.sent()).toEqual([onlyInSystemText(1042)]);
      expect(s.msgs.at(-1)).toMatchObject({ kind: "ai" });
      expect(s.tickets.answerWaiting).not.toHaveBeenCalled();
      expect(s.notifyTicket).not.toHaveBeenCalled();
    });

    it("so_no_sistema com outro assunto: o chamado novo e o link do antigo", async () => {
      const s = await noticed();
      s.run.mockResolvedValue({ output: money(null), onlyInSystem: 1042 });
      s.tickets.open.mockResolvedValue({ number: 1043, title: "cobrança em dobro", joined: false, inApp: true });
      await handleBolha(inbound("e fui cobrada duas vezes"), s.deps);
      expect(s.sent()).toEqual([`${openedText(1043, "cobrança em dobro", true)}\n\n${onlyInSystemText(1042)}`]);
    });

    it("so_no_sistema no mesmo chamado em que o handoff juntou: o link sai uma vez só", async () => {
      const s = await noticed();
      s.run.mockResolvedValue({ output: money(null), onlyInSystem: 1042 });
      s.tickets.open.mockResolvedValue({ number: 1042, title: "x", joined: true, inApp: true });
      await handleBolha(inbound("fui cobrada duas vezes"), s.deps);
      expect(s.sent()).toEqual([alreadyOpenText(1042)]);
    });

    it.each(["bug", "reclamacao"] as const)("handoff que junta (%s): aponta o chamado, sem silenciar", async (reason) => {
      const s = await noticed(handoffOutput(reason));
      s.tickets.open.mockResolvedValue({ number: 1042, title: "x", joined: true, inApp: true });
      await handleBolha(inbound("continua sem sair"), s.deps);
      expect(s.sent()).toEqual([alreadyOpenText(1042)]);
      expect(s.notifyTicket).not.toHaveBeenCalled();
      expect(s.notifyHuman.mock.calls).toEqual(reason === "reclamacao" ? [[PHONE, "Lembrete não sai", reason]] : []);
      expect(s.contacts.get(PHONE)!.humanUntil).toBeNull();
    });

    it.each(["IA desligada", "foto", "limite do dia"])("%s: resposta ao aviso recebe o link", async (kind) => {
      const s = await noticed(undefined, { ai: kind !== "IA desligada" });
      if (kind === "limite do dia") s.deps.limits = { perPhone: 0, global: 2000 };
      await handleBolha(kind === "foto" ? inbound("[foto]", { media: true }) : inbound("foi com a Ana"), s.deps);
      expect(s.sent()).toEqual([onlyInSystemText(1042)]);
      expect(s.notifyTicket).not.toHaveBeenCalled();
      expect(s.run).not.toHaveBeenCalled();
    });

    it("IA desligada e o último envio não foi aviso do chamado: fluxo normal, sem o link", async () => {
      const s = await noticed(undefined, { ai: false });
      await s.deps.store.saveOutgoing({ phone: PHONE, text: "Posso ajudar?", kind: "ai" }, NOW);
      await handleBolha(inbound("oi"), s.deps);
      expect(s.ask).toHaveBeenCalledTimes(1);
      expect(s.sent().join()).not.toContain(ticketLink(1042));
      expect(s.notifyTicket).not.toHaveBeenCalled();
    });

    it.each([false, true])("em silêncio (dono conversando: %s): nada sai", async (ownerTalking) => {
      const s = await noticed();
      if (ownerTalking) await s.deps.store.saveOwnerMessage({ id: "dono", phone: PHONE, text: "já vejo" }, HALF_HOUR, NOW);
      else s.contacts.get(PHONE)!.humanUntil = HALF_HOUR;
      await handleBolha(inbound("alô?"), s.deps);
      expect(s.sendText).not.toHaveBeenCalled();
      expect(s.notifyTicket).not.toHaveBeenCalled();
      expect(s.notifyHuman.mock.calls).toEqual(ownerTalking ? [] : [[PHONE, "alô?", "esperando"]]);
    });
  });

  it("número do dono: o comando é atendido antes de PARAR e atendimento humano; os outros seguem normal", async () => {
    const s = setup();
    await warm(s);
    const run = vi.fn().mockResolvedValue({ text: "Feito!", ai: false });
    s.deps.owner = { matches: async (d) => d === PHONE.slice(1), run };
    await s.store.setOptOut(PHONE, NOW);
    await s.store.setHumanUntil(PHONE, new Date(NOW.getTime() + 3600_000));
    expect(await handleBolha(inbound("salva a Ana"), s.deps)).toEqual({ handled: true, reason: "owner" });
    expect(s.sent()).toEqual(["Feito!"]);
    run.mockClear();
    await handleBolha(inbound("salva a Ana", { phoneDigits: "5521999990000" }), s.deps);
    expect(run).not.toHaveBeenCalled();
  });

  it("sem comando (null) ou com falha ao conferir o número, cai no caminho normal", async () => {
    const s = setup();
    await warm(s);
    s.deps.owner = { matches: async () => true, run: vi.fn().mockResolvedValue(null) };
    expect((await handleBolha(inbound("oi de novo"), s.deps)).reason).toBe("ai");
    s.deps.owner = { matches: async () => Promise.reject(new Error("x")), run: vi.fn() };
    expect((await handleBolha(inbound("e aí"), s.deps)).reason).toBe("ai");
  });
});
