// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Bolha: store e guarda de 90 dias (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let store: typeof import("@/features/bolha/store");
  let runRetention: typeof import("@/features/retention/run").runRetention;
  const P = "+5511900001111";
  const Q = "+5511900002222";

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    store = await import("@/features/bolha/store");
    ({ runRetention } = await import("@/features/retention/run"));
  });
  beforeEach(async () => {
    await admin`truncate bolha_contacts cascade`;
  });
  afterAll(async () => {
    await admin`truncate bolha_contacts cascade`;
    await admin.end();
  });

  it("primeira mensagem cria o contato; webhook repetido não grava de novo", async () => {
    const s = store.dbBolhaStore();
    const t0 = new Date("2026-12-07T12:00:00Z");
    const a = await s.saveIncoming({ id: "wa-1", phone: P, text: "oi", kind: "text" }, t0);
    expect(a).toMatchObject({ inserted: true, isNew: true, contact: { phone: P, optedOutAt: null } });
    const b = await s.saveIncoming({ id: "wa-1", phone: P, text: "oi", kind: "text" }, t0);
    expect(b).toMatchObject({ inserted: false, isNew: false });
    const c = await s.saveIncoming({ id: "wa-2", phone: P, text: "tudo bem?", kind: "text" }, t0);
    expect(c).toMatchObject({ inserted: true, isNew: false });
    expect(c.contact.firstSeenAt.toISOString()).toBe(t0.toISOString());
  });

  it("quem só recebeu aviso da Bubbly ainda é novo quando escreve (recebe a apresentação)", async () => {
    const s = store.dbBolhaStore();
    const t0 = new Date("2026-12-07T12:00:00Z");
    await admin`insert into bolha_contacts (phone) values (${P})`;
    await s.saveOutgoing({ phone: P, text: "aviso", kind: "notice" }, t0);
    expect(await s.saveIncoming({ id: "wa-1", phone: P, text: "oi", kind: "text" }, t0)).toMatchObject({ isNew: true });
    expect(await s.saveIncoming({ id: "wa-2", phone: P, text: "?", kind: "text" }, t0)).toMatchObject({ isNew: false });
  });

  it("histórico traz as últimas N em ordem cronológica", async () => {
    const s = store.dbBolhaStore();
    await s.saveIncoming({ id: "wa-1", phone: P, text: "1", kind: "text" }, new Date("2026-12-07T12:00:00Z"));
    await s.saveOutgoing({ phone: P, text: "2", kind: "ai" }, new Date("2026-12-07T12:01:00Z"));
    await s.saveIncoming({ id: "wa-3", phone: P, text: "3", kind: "text" }, new Date("2026-12-07T12:02:00Z"));
    expect(await s.history(P, 2)).toEqual([
      { role: "out", text: "2", kind: "ai" },
      { role: "in", text: "3", kind: "text" },
    ]);
  });

  it("mensagem do dono: cria o contato, cala a IA e repetida não duplica", async () => {
    const s = store.dbBolhaStore();
    const t0 = new Date("2026-12-07T12:00:00Z");
    const until = new Date("2026-12-08T00:00:00Z");
    await s.saveOwnerMessage({ id: "wa-own-1", phone: P, text: "já te ajudo" }, until, t0);
    await s.saveOwnerMessage({ id: "wa-own-1", phone: P, text: "já te ajudo" }, until, t0);
    const h = await s.history(P, 10);
    expect(h).toEqual([{ role: "out", text: "já te ajudo", kind: "person" }]);
    const r = await s.saveIncoming({ id: "wa-2", phone: P, text: "obrigada", kind: "text" }, t0);
    expect(r.contact.humanUntil?.toISOString()).toBe(until.toISOString());
  });

  it("a espera curta da equipe não encurta o silêncio de quando o dono está na conversa", async () => {
    const s = store.dbBolhaStore();
    const t0 = new Date("2026-12-07T12:00:00Z");
    const ownerUntil = new Date("2026-12-08T00:00:00Z");
    await s.saveOwnerMessage({ id: "wa-own-1", phone: P, text: "já te ajudo" }, ownerUntil, t0);
    await s.setHumanUntil(P, new Date("2026-12-07T12:30:00Z"));
    const r = await s.saveIncoming({ id: "wa-2", phone: P, text: "obrigada", kind: "text" }, t0);
    expect(r.contact.humanUntil?.toISOString()).toBe(ownerUntil.toISOString());
  });

  it("mensagem do dono não tira quem mandou PARAR do PARAR", async () => {
    const s = store.dbBolhaStore();
    const t0 = new Date("2026-12-07T12:00:00Z");
    await s.saveIncoming({ id: "wa-1", phone: P, text: "oi", kind: "text" }, t0);
    await s.setOptOut(P, t0);
    await s.saveOwnerMessage({ id: "wa-own-1", phone: P, text: "oi" }, new Date("2026-12-08T00:00:00Z"), t0);
    const r = await s.saveIncoming({ id: "wa-2", phone: P, text: "?", kind: "text" }, t0);
    expect(r.contact.optedOutAt?.toISOString()).toBe(t0.toISOString());
  });

  it("PARAR e ATENDENTE ficam gravados no contato", async () => {
    const s = store.dbBolhaStore();
    const t0 = new Date("2026-12-07T12:00:00Z");
    const until = new Date("2026-12-07T14:00:00Z");
    await s.saveIncoming({ id: "wa-1", phone: P, text: "oi", kind: "text" }, t0);
    await s.setOptOut(P, t0);
    await s.setHumanUntil(P, until);
    const r = await s.saveIncoming({ id: "wa-2", phone: P, text: "de novo", kind: "text" }, t0);
    expect(r.contact.optedOutAt?.toISOString()).toBe(t0.toISOString());
    expect(r.contact.humanUntil?.toISOString()).toBe(until.toISOString());
  });

  it("conta respostas da IA no dia de São Paulo, por telefone ou de todos", async () => {
    const s = store.dbBolhaStore();
    const t = (iso: string) => new Date(iso);
    await s.saveIncoming({ id: "wa-p", phone: P, text: "oi", kind: "text" }, t("2026-12-07T02:00:00Z"));
    await s.saveIncoming({ id: "wa-q", phone: Q, text: "oi", kind: "text" }, t("2026-12-07T12:00:00Z"));
    // 02:00Z = 23:00 do dia 6 em SP: não conta no dia 7
    await s.saveOutgoing({ phone: P, text: "ontem", kind: "ai" }, t("2026-12-07T02:00:00Z"));
    await s.saveOutgoing({ phone: P, text: "hoje", kind: "ai" }, t("2026-12-07T04:00:00Z"));
    await s.saveOutgoing({ phone: P, text: "menu", kind: "menu" }, t("2026-12-07T05:00:00Z"));
    await s.saveOutgoing({ phone: Q, text: "hoje", kind: "ai" }, t("2026-12-07T12:00:00Z"));
    const now = t("2026-12-07T15:00:00Z");
    expect(await s.aiCountToday(P, now)).toBe(1);
    expect(await s.aiCountToday(null, now)).toBe(2);
  });

  it("limpeza diária apaga conversa com mais de 90 dias e o contato que ficou vazio", async () => {
    const s = store.dbBolhaStore();
    await s.saveIncoming({ id: "wa-old", phone: P, text: "velha", kind: "text" }, new Date("2026-08-01T12:00:00Z"));
    await s.saveIncoming({ id: "wa-q-old", phone: Q, text: "velha", kind: "text" }, new Date("2026-08-01T12:00:00Z"));
    await s.saveIncoming({ id: "wa-q-new", phone: Q, text: "nova", kind: "text" }, new Date("2026-12-01T12:00:00Z"));
    const r = await runRetention(new Date("2026-12-07T12:00:00Z"));
    expect(r.bolha).toBe(2);
    expect((await admin`select phone from bolha_contacts`).map((c) => c.phone)).toEqual([Q]);
    expect((await admin`select text from bolha_messages`).map((m) => m.text)).toEqual(["nova"]);
  });

  it("conversas com o dono: só as que ainda estão no prazo, e liberar limpa o silêncio", async () => {
    const s = store.dbBolhaStore();
    const { listHumanConversations } = await import("@/features/suporte-ia/human-conversations");
    const now = new Date("2026-12-22T12:00:00Z");
    await s.saveIncoming({ id: "wa-1", phone: P, text: "oi", kind: "text" }, now);
    await s.saveIncoming({ id: "wa-2", phone: Q, text: "oi", kind: "text" }, now);
    await s.setHumanUntil(P, new Date("2026-12-23T00:00:00Z"));
    await s.setHumanUntil(Q, new Date("2026-12-22T11:00:00Z"));
    expect(await listHumanConversations(now)).toEqual([{ phone: P, humanUntil: "2026-12-23T00:00:00.000Z" }]);
    await s.setHumanUntil(P, null);
    expect(await listHumanConversations(now)).toEqual([]);
  });
});
