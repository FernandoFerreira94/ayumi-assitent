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
