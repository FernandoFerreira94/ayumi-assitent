// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const state = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user: { id: state.userId }, session: { id: "s-phone" } }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ADMIN = "adm-phone-u";

d("WhatsApp do suporte (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let contact: typeof import("@/features/support/contact");
  let actions: typeof import("@/features/support/admin-actions");

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    process.env.ADMIN_USER_IDS = ADMIN;
    contact = await import("@/features/support/contact");
    actions = await import("@/features/support/admin-actions");
  });
  afterAll(async () => {
    await db`delete from platform_support_contact`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db.end();
  });
  beforeEach(async () => {
    await db`delete from platform_support_contact`;
  });

  it("sem linha, devolve o número padrão", async () => {
    await expect(contact.getSupportPhone()).resolves.toBe("+5512992184940");
  });

  it("grava e troca mantendo uma linha só", async () => {
    await contact.setSupportPhone("+5511987654321", "u1");
    await expect(contact.getSupportPhone()).resolves.toBe("+5511987654321");
    await contact.setSupportPhone("+5512992184940", "u2");
    await expect(contact.getSupportPhone()).resolves.toBe("+5512992184940");
    const rows = await db`select updated_by from platform_support_contact`;
    expect(rows.map((r) => r.updated_by)).toEqual(["u2"]);
  });

  it("tabela ausente (código no ar antes da migration) devolve o padrão", async () => {
    await db`alter table platform_support_contact rename to platform_support_contact_x`;
    try {
      await expect(contact.getSupportPhone()).resolves.toBe("+5512992184940");
    } finally {
      await db`alter table platform_support_contact_x rename to platform_support_contact`;
    }
  });

  it("quem não é admin recebe 404 e nada é gravado", async () => {
    state.userId = "outra";
    await expect(actions.saveSupportPhone({ phone: "(11) 98765-4321" })).rejects.toThrow("NOT_FOUND");
    expect(await db`select 1 from platform_support_contact`).toHaveLength(0);
  });

  it("número inválido é recusado e o atual fica", async () => {
    state.userId = ADMIN;
    await contact.setSupportPhone("+5512992184940", ADMIN);
    await expect(actions.saveSupportPhone({ phone: "(00) 99218-4940" })).resolves.toEqual({
      ok: false,
      code: "VALIDATION",
      field: "phone",
    });
    await expect(contact.getSupportPhone()).resolves.toBe("+5512992184940");
  });

  it("número válido grava e registra sem o telefone", async () => {
    state.userId = ADMIN;
    await expect(actions.saveSupportPhone({ phone: "(11) 98765-4321" })).resolves.toMatchObject({ ok: true });
    await expect(contact.getSupportPhone()).resolves.toBe("+5511987654321");
    const rows = await db`select target from admin_audit_log where user_id = ${ADMIN} and action = 'support_phone_changed'`;
    expect(rows.map((r) => r.target)).toEqual([null]);
  });

  it("app_user não lê", async () => {
    await expect(
      db.begin(async (tx) => {
        await tx`set local role app_user`;
        await tx`select 1 from platform_support_contact limit 1`;
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
