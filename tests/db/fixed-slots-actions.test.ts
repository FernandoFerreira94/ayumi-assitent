// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as { to: string; text: string }[]);
const whats = vi.hoisted(() => ({ down: false }));
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (to: string, text: string) => {
      if (whats.down) throw new Error("fora do ar");
      sent.push({ to, text });
      return { id: `fx${sent.length}-${Math.random()}` };
    },
  }),
}));
const synced = vi.hoisted(() => [] as string[]);
vi.mock("@/features/google/server", () => ({
  syncAppointmentSafe: async (_t: string, id: string) => {
    synced.push(id);
    return "off";
  },
}));
const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, userId: null });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Domingo bem no futuro: a janela e a "próxima" não dependem do dia em que o teste roda
const START = "2031-12-14";
const FRIDAYS = ["2031-12-19", "2031-12-26", "2032-01-02", "2032-01-09"];
const RULE = { weekday: 5, time: "18:00", everyWeeks: 1, startsOn: START };

d("ações do horário fixo (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, PKG: string;
  let actions: typeof import("@/features/fixed-slots/actions");
  let toInstant: typeof import("@/lib/dates").toInstant;

  beforeAll(async () => {
    const { withTenant } = await import("@/db/client");
    ({ toInstant } = await import("@/lib/dates"));
    actions = await import("@/features/fixed-slots/actions");
    const pk = await import("@/features/wallet/packages");
    admin = postgres(url!, { max: 1 });
    sell = (sessions) =>
      withTenant(T, async (tx) => {
        const templateId = (await pk.createTemplate(tx, T, {
          kind: "sessions",
          name: `Pacote ${sessions}`,
          serviceIds: [S],
          sessionsPaid: null,
          sessionsTotal: sessions,
          priceCents: sessions * 8000,
          startsOn: null,
          endsOn: null,
          maxClients: null,
        }))!;
        const r = await pk.sellPackage(tx, { tenantId: T, clientId: C, templateId, method: "pix", today: START });
        if (!r.ok) throw new Error(r.reason);
        return r.clientPackageId;
      });
  });
  let sell: (sessions: number) => Promise<string>;

  beforeEach(async () => {
    sent.length = 0;
    synced.length = 0;
    whats.down = false;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Studio Ações', ${`fx-${Math.random()}`}) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    for (const weekday of [1, 2, 3, 4, 5, 6])
      await admin`insert into working_hours (tenant_id, weekday, opens, closes) values (${T}, ${weekday}, '09:00', '20:00')`;
    session.tenantId = T;
    PKG = await sell(4);
  });
  afterAll(async () => admin.end());

  const input = (over: object = {}) => ({ clientId: C, clientPackageId: PKG, serviceIds: [S], rule: RULE, ...over });
  const create = async () => {
    const r = await actions.createFixedSlotAction(input());
    if (!r.ok) throw new Error(r.code);
    return r.data;
  };
  const series = (slot: string) =>
    admin`select id, fixed_date::text as day, status from appointments where fixed_slot_id = ${slot} order by starts_at`;
  const items = FRIDAYS.map((date) => ({ date, time: "18:00" }));

  it("entrada inválida: VALIDATION com o campo, sem tocar no banco", async () => {
    expect(await actions.createFixedSlotAction(input({ rule: { ...RULE, everyWeeks: 3 } }))).toMatchObject({
      ok: false,
      code: "VALIDATION",
      field: "rule.everyWeeks",
    });
    expect(await actions.createFixedSlotAction(input({ rule: { ...RULE, time: "25:00" } }))).toMatchObject({
      field: "rule.time",
    });
    expect(await actions.createFixedSlotAction(input({ rule: { ...RULE, weekday: 7 } }))).toMatchObject({
      field: "rule.weekday",
    });
    expect(await actions.createFixedSlotAction(input({ serviceIds: Array(6).fill(S) }))).toMatchObject({
      field: "serviceIds",
    });
    expect(await actions.bookAllAction({ ...input(), items: Array(31).fill(items[0]) })).toMatchObject({
      field: "items",
    });
    expect(await actions.endFixedSlotAction({ id: "x", cancelFuture: true })).toMatchObject({ code: "VALIDATION" });
    expect(await actions.createFixedSlotAction(null)).toMatchObject({ code: "VALIDATION" });
    expect((await admin`select count(*)::int n from fixed_slots where tenant_id = ${T}`)[0]!.n).toBe(0);
    expect(sent).toEqual([]);
  });

  it("salão gupshup não manda as datas pela instância antiga da Evolution", async () => {
    await admin`update tenants set whatsapp_provider = 'gupshup' where id = ${T}`;
    expect((await create()).message).toBe("skipped");
    expect(sent).toEqual([]);
  });

  it("criar marca, sincroniza o Google e manda uma mensagem só com as datas", async () => {
    const r = await create();
    expect(r).toMatchObject({ created: FRIDAYS, missed: [], message: "sent" });
    const ids = (await series(r.id)).map((a) => a.id);
    expect(synced.sort()).toEqual([...ids].sort());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      to: "+5511977771111",
      text: "Oi, Ana! Seu horário fixo ficou toda sexta, 18:00 (Corte).\nPróximas: 19/12, 26/12, 02/01 e 09/01.\nEu te lembro um dia antes de cada uma.",
    });
    expect((await admin`select body from messages where tenant_id = ${T}`).map((m) => m.body)).toEqual([sent[0]!.text]);
  });

  it("cliente com SAIR, sem telefone ou estúdio sem WhatsApp: cria e não manda", async () => {
    await admin`update clients set opted_out_at = now() where id = ${C}`;
    expect(await create()).toMatchObject({ message: "skipped", created: FRIDAYS });
    await admin`update clients set opted_out_at = null, phone_e164 = null where id = ${C}`;
    PKG = await sell(4);
    expect(await actions.createFixedSlotAction(input({ rule: { ...RULE, time: "10:00" } }))).toMatchObject({
      data: { message: "skipped" },
    });
    await admin`update clients set phone_e164 = '+5511977771111' where id = ${C}`;
    await admin`update tenants set whatsapp_instance = null where id = ${T}`;
    PKG = await sell(4);
    expect(await actions.createFixedSlotAction(input({ rule: { ...RULE, time: "12:00" } }))).toMatchObject({
      data: { message: "skipped" },
    });
    expect(sent).toEqual([]);
  });

  it("falha no WhatsApp não desfaz o horário fixo", async () => {
    whats.down = true;
    const r = await create();
    expect(r.message).toBe("failed");
    expect(await series(r.id)).toHaveLength(4);
  });

  it("agendar todas: marca, sincroniza e manda as datas sem falar em horário fixo", async () => {
    const r = await actions.bookAllAction({ ...input(), items });
    if (!r.ok) throw new Error(r.code);
    expect(r.data.ids).toHaveLength(4);
    expect(synced).toEqual(r.data.ids);
    expect(r.data.message).toBe("sent");
    expect(sent[0]!.text).toContain("Suas sessões de Corte ficaram marcadas:\nPróximas: 19/12, 26/12, 02/01 e 09/01.");
  });

  it("prévia e erro de horário ocupado", async () => {
    await actions.bookAllAction({ ...input(), items: [items[0]!] });
    const p = await actions.previewFixedAction({ clientId: C, serviceIds: [S], dates: items.slice(0, 2) });
    expect(p).toMatchObject({ ok: true, data: [{ check: "busy" }, { check: "free" }] });
    expect(await actions.bookAllAction({ ...input(), items })).toMatchObject({
      ok: false,
      code: "SLOT_TAKEN",
      field: "items.0",
    });
  });

  it("ficha da cliente, mudar, encerrar", async () => {
    expect(await actions.loadClientFixedSlot(C)).toEqual({ ok: true, data: null });
    const r = await create();
    expect(await actions.loadClientFixedSlot(C)).toEqual({
      ok: true,
      data: {
        id: r.id,
        clientPackageId: PKG,
        serviceIds: [S],
        label: "toda sexta, 18:00",
        rule: RULE,
        serviceName: "Corte",
        used: 4,
        total: 4,
        done: 0,
        marked: 4,
        next: toInstant(FRIDAYS[0]!, "18:00").toISOString(),
        upcoming: 4,
        misses: [],
      },
    });
    synced.length = 0;
    sent.length = 0;
    const old = (await series(r.id)).map((a) => a.id);
    const up = await actions.updateFixedSlotAction({ id: r.id, rule: { ...RULE, weekday: 6, time: "10:00" } });
    if (!up.ok) throw new Error(up.code);
    expect(up.data.created).toEqual(["2031-12-20", "2031-12-27", "2032-01-03", "2032-01-10"]);
    const fresh = (await series(up.data.id)).map((a) => a.id);
    expect(synced.sort()).toEqual([...old, ...fresh].sort());

    synced.length = 0;
    expect(await actions.endFixedSlotAction({ id: up.data.id, cancelFuture: true })).toEqual({
      ok: true,
      data: { cancelled: 4 },
    });
    expect(synced.sort()).toEqual(fresh.sort());
    expect(await actions.loadClientFixedSlot(C)).toEqual({ ok: true, data: null });
    // Só a criação manda mensagem
    expect(sent).toEqual([]);
  });

  it("ficha: marcada não é feita, e o pacote todo marcado continua na lista", async () => {
    const r = await create();
    const { loadClientCard } = await import("@/features/clients/actions");
    const packages = async () => {
      const card = await loadClientCard(C);
      if (!card.ok) throw new Error(card.code);
      return card.data.packages;
    };
    expect(await packages()).toMatchObject([{ id: PKG, left: 0, marked: 4 }]);

    const [first] = await series(r.id);
    await admin`update appointments set status = 'done' where id = ${first!.id}`;
    expect(await actions.loadClientFixedSlot(C)).toMatchObject({ data: { done: 1, marked: 3 } });

    // Tudo feito: o pacote acabou e sai da ficha, como antes
    await admin`update appointments set status = 'done' where fixed_slot_id = ${r.id}`;
    expect(await packages()).toEqual([]);
  });

  it("dia não marcado: aparece na ficha e dá para escolher outro ou pular", async () => {
    for (const date of FRIDAYS.slice(1, 3))
      await admin`insert into blocks (tenant_id, starts_at, ends_at, reason)
        values (${T}, ${toInstant(date, "17:00")}, ${toInstant(date, "20:00")}, 'Folga')`;
    await create();
    const loaded = await actions.loadClientFixedSlot(C);
    if (!loaded.ok || !loaded.data) throw new Error("sem horário fixo");
    const [first, second] = loaded.data.misses;
    expect(loaded.data.misses.map((m) => [m.onDate, m.reason])).toEqual([
      [FRIDAYS[1], "blocked"],
      [FRIDAYS[2], "blocked"],
    ]);
    synced.length = 0;
    expect(
      await actions.resolveMissAction({ missId: first!.id, action: { date: FRIDAYS[1]!, time: "10:00" } }),
    ).toEqual({ ok: true, data: undefined });
    expect(synced).toHaveLength(1);
    expect(await actions.resolveMissAction({ missId: second!.id, action: "skip" })).toMatchObject({ ok: true });
    expect(await actions.loadClientFixedSlot(C)).toMatchObject({ data: { misses: [], upcoming: 3 } });
    expect(await actions.resolveMissAction({ missId: second!.id, action: "skip" })).toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("telas: a prévia de quem muda não vê a própria série como ocupada; a ficha carrega a regra do card", async () => {
    const r = await create();
    const ask = { clientId: C, serviceIds: [S], dates: [items[0]!] };
    expect(await actions.previewFixedAction(ask)).toMatchObject({ data: [{ check: "busy" }] });
    expect(await actions.previewFixedAction({ ...ask, slotId: r.id })).toMatchObject({ data: [{ check: "free" }] });
    PKG = await sell(4);
    const other = await actions.createFixedSlotAction(input({ rule: { ...RULE, time: "10:00" } }));
    if (!other.ok) throw new Error(other.code);
    expect(await actions.loadClientFixedSlot(C)).toMatchObject({ data: { id: other.data.id } });
    expect(await actions.loadClientFixedSlot(C, r.id)).toMatchObject({ data: { id: r.id } });
  });

  it("conta só consulta não grava", async () => {
    const tenant = await import("@/lib/tenant");
    const spy = vi.spyOn(tenant, "requireWritableTenant").mockRejectedValueOnce({ code: "ACCOUNT_READ_ONLY" });
    expect(await actions.createFixedSlotAction(input())).toMatchObject({ code: "ACCOUNT_READ_ONLY" });
    spy.mockRestore();
  });
});
