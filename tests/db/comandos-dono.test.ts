// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const state = vi.hoisted(() => ({ userId: "", sent: [] as string[], fail: false }));
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user: { id: state.userId }, session: { id: "s-owner" } }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/support/messaging", () => ({
  supportMessaging: () => ({
    sendText: async (to: string) => {
      if (state.fail) throw new Error("fora");
      state.sent.push(to);
    },
  }),
}));

const ADMIN = "adm-owner-u";
const PHONE = "+5511988887777";

d("número do dono (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let owner: typeof import("@/features/comandos-dono/owner");
  let actions: typeof import("@/features/comandos-dono/admin-actions");

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    process.env.ADMIN_USER_IDS = ADMIN;
    owner = await import("@/features/comandos-dono/owner");
    actions = await import("@/features/comandos-dono/admin-actions");
  });
  afterAll(async () => {
    await db`delete from platform_support_contact`;
    await db`delete from owner_wa_requests`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db.end();
  });
  beforeEach(async () => {
    state.userId = ADMIN;
    state.sent = [];
    state.fail = false;
    await db`delete from platform_support_contact`;
    await db`delete from owner_wa_requests`;
  });

  it("sem número salvo não há dono", async () => {
    await expect(owner.getOwner()).resolves.toBeNull();
  });

  it("salvar guarda o número ligado ao admin e manda o aviso", async () => {
    const r = await actions.saveOwnerPhone({ phone: "(11) 98888-7777" });
    expect(r).toEqual({ ok: true, data: { noticeSent: true } });
    expect(state.sent).toEqual([PHONE]);
    await expect(owner.getOwner()).resolves.toEqual({ phone: PHONE, userId: ADMIN });
  });

  it("aviso que falha não desfaz o salvamento", async () => {
    state.fail = true;
    await expect(actions.saveOwnerPhone({ phone: PHONE })).resolves.toEqual({ ok: true, data: { noticeSent: false } });
    await expect(owner.getOwner()).resolves.toEqual({ phone: PHONE, userId: ADMIN });
  });

  it("recusa número inválido e o próprio número do suporte", async () => {
    await expect(actions.saveOwnerPhone({ phone: "11 9" })).resolves.toMatchObject({ ok: false, field: "phone" });
    await expect(actions.saveOwnerPhone({ phone: "(12) 99218-4940" })).resolves.toMatchObject({ ok: false, field: "phone" });
  });

  it("quem sai do ADMIN_USER_IDS deixa de valer", async () => {
    await actions.saveOwnerPhone({ phone: PHONE });
    process.env.ADMIN_USER_IDS = "outro";
    await expect(owner.getOwner()).resolves.toBeNull();
    process.env.ADMIN_USER_IDS = ADMIN;
  });

  it("desligar apaga o número e cancela o pedido aberto", async () => {
    await actions.saveOwnerPhone({ phone: PHONE });
    await db`insert into owner_wa_requests (message_id, phone, payload, status, expires_at)
      values ('m1', ${PHONE}, '{}', 'pending', now() + interval '15 minutes')`;
    await actions.disableOwnerCommands();
    await expect(owner.getOwner()).resolves.toBeNull();
    expect((await db`select status from owner_wa_requests`).map((r) => r.status)).toEqual(["canceled"]);
  });

  it("app_user não lê contatos nem pedidos", async () => {
    for (const table of ["platform_leads", "owner_wa_requests"]) {
      await expect(
        db.begin(async (tx) => {
          await tx.unsafe("set local role app_user");
          await tx.unsafe(`select 1 from ${table}`);
        }),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

d("comandos do dono no banco", () => {
  const PHONE = "+5511911112222";
  let db: ReturnType<typeof postgres>;
  let execute: typeof import("@/features/comandos-dono/deps").execute;
  let dbRequests: typeof import("@/features/comandos-dono/requests").dbRequests;
  let usedToday: typeof import("@/features/comandos-dono/requests").usedToday;
  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    ({ execute } = await import("@/features/comandos-dono/deps"));
    ({ dbRequests, usedToday } = await import("@/features/comandos-dono/requests"));
    await db`delete from owner_wa_requests`;
  });
  afterAll(async () => {
    await db`delete from owner_wa_requests`;
    await db`delete from platform_leads where phone_e164 = '+5511955554444'`;
    await db.end();
  });
  const order = { lead: { name: "Nova Pessoa", phone: "+5511955554444", email: null, note: null }, days: 30, welcome: false };
  const form = { nome: "Nova Pessoa", telefone: "11 95555-4444", email: null, nota: null, dias: 30, boas_vindas: false };
  const open = (now: Date) =>
    dbRequests.open({ messageId: `m-${now.getTime()}-${Math.random()}`, phone: PHONE, status: "pending", payload: { form, order, tenantId: null }, now });

  it("sim duas vezes grava uma vez; conta no teto do dia", async () => {
    const now = new Date();
    const id = await open(now);
    const [a, b] = await Promise.all([
      execute({ requestId: id, order, tenantId: null, now }),
      execute({ requestId: id, order, tenantId: null, now }),
    ]);
    expect([a.status, b.status].sort()).toEqual(["gone", "ok"]);
    expect((await usedToday(now)).grants).toBe(1);
  });

  it("um aberto por vez; vencido é avisado uma vez só", async () => {
    const now = new Date();
    await open(now);
    const second = await open(new Date(now.getTime() + 1));
    expect((await dbRequests.current(PHONE, now))).toMatchObject({ id: second });
    const later = new Date(now.getTime() + 16 * 60_000);
    expect(await dbRequests.current(PHONE, later)).toEqual({ expired: true });
    expect(await dbRequests.current(PHONE, later)).toBeNull();
  });
});
