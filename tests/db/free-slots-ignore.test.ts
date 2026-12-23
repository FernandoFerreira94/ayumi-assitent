// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-14"; // terça
const at = (time: string) => `${DATE} ${time}-03`;

d("loadFreeSlots para mudar um atendimento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, bia: string, ownId: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let loadFreeSlots: typeof import("@/features/hours/free").loadFreeSlots;

  // salão próprio, isolado pelo RLS: não precisa limpar o banco antes
  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ loadFreeSlots } = await import("@/features/hours/free"));
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Remarca') returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    const [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977774444') returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${T},2,'09:00','12:00')`;
    [{ id: ownId }] = await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${T},${cli},${svc},8000,${at("10:00")}::timestamptz,${at("11:00")}::timestamptz,${at("11:00")}::timestamptz,'confirmed') returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',9) returning id`;
    await admin`insert into working_hours (tenant_id,professional_id,weekday,opens,closes) values (${T},${bia},2,'14:00','16:00')`;
    await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${T},${cli},${svc},${bia},8000,${at("14:00")}::timestamptz,${at("15:00")}::timestamptz,${at("15:00")}::timestamptz,'confirmed')`;
  });
  afterAll(async () => admin.end());

  const times = async (extra: { professionalId?: string; ignoreId?: string } = {}) => {
    const now = new Date("2030-05-01T12:00:00-03:00");
    const days = await withTenant(T, (tx) => loadFreeSlots(tx, { from: DATE, days: 1, durationMin: 60, now, ...extra }));
    return days[0]?.times ?? [];
  };

  it("o próprio horário só deixa de ocupar quando é ignorado", async () => {
    expect(await times()).toEqual(["09:00", "11:00"]);
    expect(await times({ ignoreId: ownId })).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("com a profissional indicada valem a agenda e o expediente dela", async () => {
    expect(await times({ professionalId: bia })).toEqual(["15:00"]);
  });
});
