// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// O sistema envia antes de gravar: o eco fromMe do WhatsApp pode chegar antes e ser gravado como 'phone'.
d("eco do WhatsApp x mensagem do sistema (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, A: string;
  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  let recordMessage: typeof import("@/features/messaging/store").recordMessage;
  let withTenant: typeof import("@/db/client").withTenant;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();
  const deps = {
    portFor: async () => (fakePort({ sendText: async () => ({ id: "nunca" }) })),
    push: null,
    now,
  };
  const echo = (id: string, text: string) =>
    handleInbound(
      { tenantId: T, externalId: id, fromMe: true, phoneDigits: "5511987650009", text },
      deps,
    );
  const system = (id: string, kind: "reminder" | "auto_reply" | "manual", body: string) =>
    withTenant(T, (tx) =>
      recordMessage(tx, T, { clientId: C, appointmentId: A, direction: "out", kind, body, externalId: id }),
    );
  const row = async (id: string) =>
    (await admin`select kind, appointment_id, delivery from messages where external_id = ${id}`) as unknown as {
      kind: string;
      appointment_id: string | null;
      delivery: string | null;
    }[];

  beforeAll(async () => {
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    ({ recordMessage } = await import("@/features/messaging/store"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio Eco', 'studio-eco') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Eva Lima','+5511987650009') returning id`;
    [{ id: A }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},${at(72)},${at(73)},8000,'pending_confirmation') returning id`;
  });
  afterAll(async () => admin.end());

  it("eco gravado antes vira a mensagem do sistema", async () => {
    expect(await echo("e1", "Lembrete X")).toMatchObject({ handled: true });
    expect((await row("e1"))[0].kind).toBe("phone");
    expect(await system("e1", "reminder", "Lembrete X")).not.toBeNull();
    const rows = await row("e1");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "reminder", appointment_id: A, delivery: "pending" });
  });

  it("eco com tique já recebido mantém o tique", async () => {
    const { applyDeliveries } = await import("@/features/messaging/delivery");
    await echo("e2", "Resposta automática");
    expect(await applyDeliveries([{ tenantId: T, externalId: "e2", delivery: "delivered" }])).toBe(1);
    await system("e2", "auto_reply", "Resposta automática");
    expect((await row("e2"))[0]).toMatchObject({ kind: "auto_reply", delivery: "delivered" });
  });

  it("eco depois do sistema continua do sistema", async () => {
    await system("e3", "reminder", "Lembrete Y");
    expect(await echo("e3", "Lembrete Y")).toMatchObject({ handled: false, reason: "duplicate" });
    expect((await row("e3"))[0].kind).toBe("reminder");
  });

  it("mensagem manual ou do sistema repetida não é sobrescrita", async () => {
    expect(await system("e4", "manual", "Oi Eva")).not.toBeNull();
    expect(await system("e4", "reminder", "Lembrete Z")).toBeNull();
    expect((await row("e4"))[0].kind).toBe("manual");
  });

  it("mensagem da dona sem par no sistema continua do celular", async () => {
    await echo("e5", "Te espero!");
    expect((await row("e5"))[0]).toMatchObject({ kind: "phone", delivery: null });
  });
});
