// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MessageSettings } from "@/features/reminders/core";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Todo campo da Central de mensagens precisa de GRANT UPDATE para o app_user (0090 esqueceu o do sinal). */
d("Central de mensagens grava com o papel do app (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;
  let core: typeof import("@/features/reminders/core");
  let withTenant: typeof import("@/db/client").withTenant;

  beforeAll(async () => {
    core = await import("@/features/reminders/core");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio M') returning id`;
  });
  afterAll(async () => admin.end());

  const patches: Partial<MessageSettings>[] = [
    { bookingOn: false, bookingTemplate: "a" },
    { first: false, hours: 20, reminderTemplate: "b" },
    { secondHours: 2, secondTemplate: "c" },
    { depositOn: false },
    { depositTemplate: "d" },
    { rescheduleOn: false, rescheduleTemplate: "e", rescheduleOfferAuto: false },
    { cancelOn: false, cancelTemplate: "f" },
    { replyOn: false, replyConfirm: "g", replyReschedule: "h", replyCancel: "i" },
    { fullName: true, packageLine: false },
  ];

  it.each(patches)("grava %o", async (patch) => {
    await withTenant(T, (tx) => core.saveMessageSettings(tx, T, patch));
    expect(await withTenant(T, (tx) => core.getMessageSettings(tx))).toMatchObject(patch);
  });
});
