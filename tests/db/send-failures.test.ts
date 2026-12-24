// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";
import { MessagingOfflineError } from "@/features/messaging/port";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("registro das falhas de envio (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let withTenant: typeof import("@/db/client").withTenant;
  let recordSendFailure: typeof import("@/features/messaging/send-failures").recordSendFailure;
  let sendReminders: typeof import("@/features/reminders/core").sendReminders;
  let runRetention: typeof import("@/features/retention/run").runRetention;
  let T = "";
  let C = "";
  let S = "";
  const offline = fakePort({
    sendText: async (): Promise<{ id: string | null }> => {
      throw new MessagingOfflineError("closed");
    },
  });
  // Véspera, 12h BRT: fora do horário silencioso e dentro da janela do 1º aviso
  const now = new Date("2026-11-09T15:00:00Z");

  const add = async (starts: string) => {
    const [r] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents)
      values (${T},${C},${S},${starts},${new Date(new Date(starts).getTime() + 3600_000).toISOString()},10000) returning id`;
    return r!.id as string;
  };

  beforeAll(async () => {
    assertTestDatabase();
    ({ withTenant } = await import("@/db/client"));
    ({ recordSendFailure } = await import("@/features/messaging/send-failures"));
    ({ sendReminders } = await import("@/features/reminders/core"));
    ({ runRetention } = await import("@/features/retention/run"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Falhas') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511987650002') returning id`;
  });
  beforeEach(async () => {
    await admin`delete from appointments where tenant_id = ${T}`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("a segunda falha do mesmo horário e tipo soma na mesma linha", async () => {
    const id = await add("2026-11-10T13:00:00Z");
    const later = new Date(now.getTime() + 5 * 60_000);
    const base = { tenantId: T, appointmentId: id, kind: "reminder" as const };
    await withTenant(T, (tx) => recordSendFailure(tx, { ...base, reason: "transient", now }));
    await withTenant(T, (tx) => recordSendFailure(tx, { ...base, reason: "offline", now: later }));
    const rows = await admin`select attempts, reason, first_at, last_at from message_send_failures`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ attempts: 2, reason: "offline", first_at: now, last_at: later });
  });

  it("lembrete com o WhatsApp offline grava a falha, também de quem não foi tentado, e libera para nova tentativa", async () => {
    await add("2026-11-10T13:00:00Z");
    await add("2026-11-10T14:00:00Z");
    const r = await withTenant(T, (tx) => sendReminders(tx, offline, now));
    expect(r).toEqual({ sent: 0, failed: 2, offline: true });
    expect(await admin`select kind, reason from message_send_failures`).toEqual([
      { kind: "reminder", reason: "offline" },
      { kind: "reminder", reason: "offline" },
    ]);
    expect(await admin`select 1 from appointments where tenant_id = ${T} and reminder_sent_at is null`).toHaveLength(2);
  });

  it("erro ao gravar a falha não desfaz o release nem muda o resultado da rodada", async () => {
    await add("2026-11-10T13:00:00Z");
    await admin`revoke insert on message_send_failures from app_user`;
    try {
      const r = await withTenant(T, (tx) => sendReminders(tx, offline, now));
      expect(r).toEqual({ sent: 0, failed: 1, offline: true });
    } finally {
      await admin`grant insert on message_send_failures to app_user`;
    }
    expect(await admin`select 1 from message_send_failures`).toHaveLength(0);
    expect(await admin`select 1 from appointments where tenant_id = ${T} and reminder_sent_at is null`).toHaveLength(1);
  });

  it("a retenção apaga a falha parada há mais de 30 dias", async () => {
    const old = await add("2026-11-10T13:00:00Z");
    const recent = await add("2026-11-10T14:00:00Z");
    await admin`insert into message_send_failures (tenant_id, appointment_id, kind, reason, last_at)
      values (${T}, ${old}, 'booking', 'offline', '2026-10-01T00:00:00Z'),
             (${T}, ${recent}, 'booking', 'offline', '2026-11-01T00:00:00Z')`;
    expect((await runRetention(now)).sendFailures).toBe(1);
    expect(await admin`select appointment_id from message_send_failures`).toEqual([{ appointment_id: recent }]);
  });
});
