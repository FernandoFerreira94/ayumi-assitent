// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** A dona (posição 0) se desativa e fica só a Bia ativa: o que entra sem profissional vai para a Bia. */
d("profissional padrão prefere as ativas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, dona: string, bia: string;
  const date = "2030-04-16";

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Inativa " + Date.now()}) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli',${"+5511" + String(Date.now()).slice(-9)}) returning id`;
    [{ id: dona }] = await admin`insert into professionals (tenant_id, display_name, position, active) values (${T},'Dona',0,false) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("agendamento sem profissional (o agendar com uma só ativa) vai para a Bia", async () => {
    const { withTenant } = await import("@/db/client");
    const { insertAppointment } = await import("@/features/appointments/core");
    const r = await withTenant(T, (tx) => insertAppointment(tx, T, { clientId: cli, serviceId: svc, date, time: "10:00" }));
    expect(r.ok).toBe(true);
    const [a] = await admin`select professional_id from appointments where tenant_id = ${T}`;
    expect(a!.professional_id).toBe(bia);
  });

  it("trigger, default_professional_id, first_professional_of e firstProfessionalId apontam a Bia", async () => {
    const { withTenant } = await import("@/db/client");
    const { defaultProfessionalId, firstProfessionalId } = await import("@/features/team/professional");
    expect(await withTenant(T, (tx) => defaultProfessionalId(tx, T))).toBe(bia);
    expect(await withTenant(T, (tx) => firstProfessionalId(tx))).toBe(bia);
    const [f] = await admin`select first_professional_of(${T}::uuid) as id`;
    expect(f!.id).toBe(bia);
    await admin`insert into working_hours (tenant_id, weekday, opens, closes) values (${T}, 2, '09:00', '18:00')`;
    const [h] = await admin`select professional_id from working_hours where tenant_id = ${T}`;
    expect(h!.professional_id).toBe(bia);
    expect(dona).not.toBe(bia);
  });
});
