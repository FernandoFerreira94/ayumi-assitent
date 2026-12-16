// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("WhatsApp do suporte (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let contact: typeof import("@/features/support/contact");

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    contact = await import("@/features/support/contact");
  });
  afterAll(async () => {
    await db`delete from platform_support_contact`;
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

  it("app_user não lê", async () => {
    await expect(
      db.begin(async (tx) => {
        await tx`set local role app_user`;
        await tx`select 1 from platform_support_contact limit 1`;
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
