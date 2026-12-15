// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = {
  userId: "",
  tenantId: "",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Profissional vê só as clientes que atendeu ou cadastrou (§5 [call]). Dona e gerente veem todas; com o recurso
 * "profissional vê todas as clientes", a profissional também. O histórico de cada uma é só com ela.
 */
d("clientes por profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, ana: string, bia: string, c1: string, c2: string, c3: string;
  const sfx = Date.now();
  const tail = String(sfx).slice(-7);
  const phone3 = `+55119${tail.slice(0, 4)}${tail.slice(4)}3`;
  let db: typeof import("@/db/client");
  let core: typeof import("@/features/clients/core");
  let scope: typeof import("@/features/clients/scope");
  let actions: typeof import("@/features/clients/actions");
  let msg: typeof import("@/features/messaging/actions");
  let store: typeof import("@/features/messaging/store");
  let features: typeof import("@/features/salon/features");
  let booking: typeof import("@/features/appointments/actions");

  const appt = async (client: string, prof: string, at: string, status: string, price = 5000) => {
    await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${client}, ${svc}, ${prof}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', ${price}, ${status})`;
  };
  const ANA = () => ({ role: "professional" as const, professionalId: ana });
  const BIA = () => ({ role: "professional" as const, professionalId: bia });
  const DONA = () => ({ role: "owner" as const, professionalId: ana });
  const GERENTE = () => ({ role: "admin" as const, professionalId: null });
  const as = (a: { role: typeof me.role; professionalId: string | null }) => {
    me = { userId: "u", tenantId: T, ...a };
  };
  const listAs = async (a: { role: typeof me.role; professionalId: string | null }, q = "") =>
    db.withTenant(T, async (tx) => {
      const id = await scope.scopeFor(tx, a);
      return { rows: await core.searchClients(tx, q, id), total: await core.countClients(tx, id) };
    });
  const names = (rows: { name: string; outsideScope?: boolean }[]) =>
    rows
      .filter((r) => !r.outsideScope)
      .map((r) => r.name)
      .sort();

  beforeAll(async () => {
    db = await import("@/db/client");
    core = await import("@/features/clients/core");
    scope = await import("@/features/clients/scope");
    actions = await import("@/features/clients/actions");
    msg = await import("@/features/messaging/actions");
    store = await import("@/features/messaging/store");
    features = await import("@/features/salon/features");
    booking = await import("@/features/appointments/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Clientes " + sfx}) returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,5000) returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: c1 }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'C1 da Ana',${`+55119${tail}1`}) returning id`;
    [{ id: c2 }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'C2 das duas',${`+55119${tail}2`}) returning id`;
    [{ id: c3 }] =
      await admin`insert into clients (tenant_id,name,phone_e164,created_by_professional_id) values (${T},'C3 da Bia',${phone3},${bia}) returning id`;
    await appt(c1, ana, "2026-09-01T13:00:00Z", "done", 5000);
    await appt(c2, ana, "2026-09-02T13:00:00Z", "done", 7000);
    await appt(c2, bia, "2026-09-03T13:00:00Z", "done", 9000);
    await appt(c2, bia, "2026-09-10T13:00:00Z", "no_show", 9000);
    await admin`insert into messages (tenant_id, client_id, direction, kind, body) values (${T}, ${c3}, 'in', 'client', 'oi')`;
    await admin`insert into messages (tenant_id, client_id, direction, kind, body) values (${T}, ${c1}, 'in', 'client', 'olá')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("Ana lista C1 e C2; Bia lista C2 e C3; dona e gerente listam as três; o total bate com a lista", async () => {
    const a = await listAs(ANA());
    expect(names(a.rows)).toEqual(["C1 da Ana", "C2 das duas"]);
    expect(a.total).toBe(2);
    const b = await listAs(BIA());
    expect(names(b.rows)).toEqual(["C2 das duas", "C3 da Bia"]);
    expect(b.total).toBe(2);
    for (const who of [DONA(), GERENTE()]) {
      const r = await listAs(who);
      expect(names(r.rows)).toEqual(["C1 da Ana", "C2 das duas", "C3 da Bia"]);
      expect(r.total).toBe(3);
    }
  });

  it("dona: exatamente as mesmas linhas da consulta sem escopo (salão de antes)", async () => {
    const [semEscopo, dona] = await db.withTenant(T, async (tx) => [
      await core.searchClients(tx, ""),
      await core.searchClients(tx, "", await scope.scopeFor(tx, DONA())),
    ]);
    expect(dona).toEqual(semEscopo);
    expect(await db.withTenant(T, (tx) => core.countClients(tx))).toBe(3);
  });

  it("histórico de C2 para a Ana mostra só os atendimentos dela", async () => {
    as(ANA());
    const h = await actions.loadClientHistory(c2, "all", null);
    if (!h.ok) throw new Error(h.code);
    expect(h.data.items).toHaveLength(1);
    expect(h.data.summary?.done).toBe(1);
    expect(h.data.summary?.noShows).toBe(0);
    const card = await actions.loadClientCard(c2);
    if (!card.ok) throw new Error(card.code);
    expect(card.data.visits).toBe(1);
    expect(card.data.spentCents).toBe(7000);
    // Bia: os dela (1 concluído e 1 falta)
    as(BIA());
    const hb = await actions.loadClientHistory(c2, "all", null);
    if (!hb.ok) throw new Error(hb.code);
    expect(hb.data.summary).toMatchObject({ done: 1, noShows: 1 });
  });

  it("dona vê o histórico todo; gerente vê todo, mas sem o gasto da cliente", async () => {
    as(DONA());
    const card = await actions.loadClientCard(c2);
    if (!card.ok) throw new Error(card.code);
    expect(card.data.visits).toBe(2);
    expect(card.data.spentCents).toBe(16000);
    as(GERENTE());
    const g = await actions.loadClientCard(c2);
    if (!g.ok) throw new Error(g.code);
    expect(g.data.visits).toBe(2);
    expect(g.data.spentCents).toBeNull();
    const gh = await actions.loadClientHistory(c2, "all", null);
    if (!gh.ok) throw new Error(gh.code);
    expect(gh.data.summary?.spent).toBeNull();
  });

  it("carteira só para a dona; pacotes (sessões, sem preço) para todos", async () => {
    const [{ id: pkg }] =
      await admin`insert into client_packages (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, expires_on)
      values (${T}, ${c2}, 'Pacote 4', ${svc}, ${[svc]}::uuid[], 4, 15000, '2026-10-10', '2099-01-01') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, client_package_id, kind, sessions, occurred_at)
      values (${T}, ${c2}, ${pkg}, 'session_grant', 4, now())`;
    await admin`insert into client_ledger (tenant_id, client_id, kind, amount_cents, sessions, occurred_at)
      values (${T}, ${c2}, 'credit_in', 2000, 0, now())`;
    as(DONA());
    const own = await actions.loadClientCard(c2);
    if (!own.ok) throw new Error(own.code);
    expect(own.data.packages).toHaveLength(1);
    expect(own.data.wallet.balanceCents).toBe(2000);
    expect(own.data.salonMoney).toBe(true);
    for (const who of [GERENTE(), ANA()]) {
      as(who);
      const card = await actions.loadClientCard(c2);
      if (!card.ok) throw new Error(card.code);
      expect(card.data.salonMoney, who.role).toBe(false);
      // Sessões do pacote sim; preço nenhum sai do servidor
      expect(card.data.packages, who.role).toEqual([
        {
          id: expect.any(String),
          name: "Pacote 4",
          left: 4,
          total: 4,
          until: expect.any(String),
          expired: false,
          expiresOn: expect.any(String),
          // o horário fixo (0136) usa sessões e serviços, sem dinheiro
          available: 4,
          marked: 0,
          services: [{ id: expect.any(String), name: expect.any(String) }],
        },
      ]);
      expect(card.data.wallet, who.role).toEqual({ balanceCents: 0, moves: [] });
    }
  });

  it("histórico: gerente sem preço, pago nem linha de pagamento; a Ana com os valores dos atendimentos dela", async () => {
    // Pagamento do atendimento da Ana em C2 (linha de dinheiro ligada ao atendimento)
    const [{ id: apA }] = await admin`select id from appointments where client_id = ${c2} and professional_id = ${ana}`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, method, sessions)
      values (${T}, ${c2}, ${apA}, 'payment', 7000, 'pix', 0)`;
    try {
      // Servidor: o que sai de history.ts
      const hist = await import("@/features/clients/history");
      const page = await db.withTenant(T, (tx) =>
        hist.clientHistoryPage(tx, c2, "all", null, 20, { salonMoney: false }),
      );
      const visits = page.items.filter((e) => e.type === "visit");
      expect(visits.length).toBeGreaterThan(0);
      for (const v of visits)
        expect(v, "gerente").toMatchObject({
          priceCents: null,
          paidCents: null,
          discountCents: null,
          extraCents: null,
          depositRequestedCents: null,
        });
      expect(page.items.filter((e) => e.type !== "visit")).toEqual([]);
      // Ação: nenhum R$ e sem o filtro de pagamentos
      as(GERENTE());
      const g = await actions.loadClientHistory(c2, "all", null);
      if (!g.ok) throw new Error(g.code);
      expect(JSON.stringify(g.data.items)).not.toMatch(/R\$/);
      expect(g.data.summary?.payments).toBe(false);
      const gp = await actions.loadClientHistory(c2, "payments", null);
      if (!gp.ok) throw new Error(gp.code);
      expect(gp.data.items).toEqual([]);
      // Ana: os valores do atendimento dela continuam
      as(ANA());
      const a = await actions.loadClientHistory(c2, "all", null);
      if (!a.ok) throw new Error(a.code);
      expect(JSON.stringify(a.data.items)).toMatch(/R\$/);
      const ap = await actions.loadClientHistory(c2, "payments", null);
      if (!ap.ok) throw new Error(ap.code);
      expect(ap.data.items.map((i) => i.kind)).toEqual(["money"]);
      expect(a.data.summary?.payments).toBe(true);
      // Dona: tudo
      as(DONA());
      const o = await actions.loadClientHistory(c2, "all", null);
      if (!o.ok) throw new Error(o.code);
      expect(o.data.summary?.payments).toBe(true);
      const op = await actions.loadClientHistory(c2, "payments", null);
      if (!op.ok) throw new Error(op.code);
      expect(op.data.items.some((i) => i.kind === "money")).toBe(true);
    } finally {
      await admin`delete from client_ledger where appointment_id = ${apA}`;
    }
  });

  it("card e histórico de C3 pela Ana: NOT_ALLOWED", async () => {
    as(ANA());
    expect(await actions.loadClientCard(c3)).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(await actions.loadClientHistory(c3, "all", null)).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
  });

  it("Ana acha C3 pelo telefone completo (só id, nome e telefone, outsideScope); com nome parcial, não", async () => {
    const digits = phone3.replace(/^\+55/, "");
    const byPhone = await listAs(ANA(), `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`);
    const out = byPhone.rows.filter((r) => r.outsideScope);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: c3, name: "C3 da Bia", phoneE164: phone3, outsideScope: true });
    expect(out[0]!.notes).toBeNull();
    expect(out[0]!.email).toBeNull();
    const byName = await listAs(ANA(), "da Bia");
    expect(byName.rows).toHaveLength(0);
    // Telefone parcial também não
    expect((await listAs(ANA(), digits.slice(0, 8))).rows.filter((r) => r.outsideScope)).toHaveLength(0);
    // A ação do agendar devolve a mesma coisa
    as(ANA());
    const r = await booking.searchBookingClients(digits);
    if (!r.ok) throw new Error(r.code);
    expect(r.data).toEqual([{ id: c3, label: "C3 da Bia", hint: expect.any(String), outsideScope: true }]);
  });

  it("telefone completo com o 55 na frente (+55, 55) também acha C3 para a Ana", async () => {
    const digits = phone3.replace(/^\+55/, "");
    for (const q of [phone3, `55${digits}`, `+55 (${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`]) {
      const out = (await listAs(ANA(), q)).rows.filter((r) => r.outsideScope);
      expect(out.map((r) => r.id), q).toEqual([c3]);
    }
  });

  it("conversa do WhatsApp de C3 não aparece para a Ana (sino e conversa)", async () => {
    const unread = await db.withTenant(T, async (tx) => store.listUnread(tx, await scope.scopeFor(tx, ANA())));
    expect(unread.map((u) => u.clientId)).toEqual([c1]);
    as(ANA());
    expect(await msg.loadConversation(c3)).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(await msg.loadChatClient(c3)).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect((await msg.loadChatClient(c1)).ok).toBe(true);
    // Dona vê as duas
    const all = await db.withTenant(T, async (tx) => store.listUnread(tx, await scope.scopeFor(tx, DONA())));
    expect(all.map((u) => u.clientId).sort()).toEqual([c1, c3].sort());
  });

  it("contatos importados pela Ana ficam como dela (aparecem na lista dela); os da dona, sem criadora", async () => {
    const contacts = await import("@/features/contacts/actions");
    const phoneA = `+55119${tail.slice(0, 4)}${tail.slice(4)}7`;
    const phoneD = `+55119${tail.slice(0, 4)}${tail.slice(4)}8`;
    as(ANA());
    expect(await contacts.importSelected({ list: [{ name: "Importada da Ana", phone: phoneA }], source: "device" })).toMatchObject({ ok: true });
    as(DONA());
    expect(await contacts.importSelected({ list: [{ name: "Importada da Dona", phone: phoneD }], source: "file" })).toMatchObject({ ok: true });
    const rows =
      await admin`select name, created_by_professional_id as by from clients where tenant_id = ${T} and name like 'Importada%' order by name`;
    expect(rows).toEqual([
      { name: "Importada da Ana", by: ana },
      { name: "Importada da Dona", by: null },
    ]);
    expect(names((await listAs(ANA(), "Importada")).rows)).toEqual(["Importada da Ana"]);
    // Só o que a profissional trouxe leva a origem, e conta no que ela compartilhou
    const [mine] = await admin`select brought_from from clients where tenant_id = ${T} and phone_e164 = ${phoneA}`;
    const [ofOwner] = await admin`select brought_from from clients where tenant_id = ${T} and phone_e164 = ${phoneD}`;
    expect([mine!.brought_from, ofOwner!.brought_from]).toEqual(["device", null]);
    const [shared] = await admin`select status, imported_count from contact_shares where tenant_id = ${T} and professional_id = ${ana}`;
    expect(shared).toMatchObject({ status: "shared", imported_count: 1 });
    // Só apaga depois de conferir a origem, que mora no próprio cliente
    await admin`delete from clients where tenant_id = ${T} and name like 'Importada%'`;
  });

  it("com 'profissional vê todas as clientes' ligado, a Ana lista as três e abre C3", async () => {
    await db.withTenant(T, (tx) => features.setFeatures(tx, { professionalSeesAllClients: true }));
    const a = await listAs(ANA());
    expect(names(a.rows)).toEqual(["C1 da Ana", "C2 das duas", "C3 da Bia"]);
    expect(a.total).toBe(3);
    as(ANA());
    expect((await actions.loadClientCard(c3)).ok).toBe(true);
    await db.withTenant(T, (tx) => features.setFeatures(tx, { professionalSeesAllClients: false }));
  });
});
