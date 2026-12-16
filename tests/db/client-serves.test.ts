// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("quem atende (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, svc: string, ana: string, bia: string, carla: string, x: string, y: string, z: string;
  let db: typeof import("@/db/client");
  let core: typeof import("@/features/clients/core");

  const appt = async (tid: string, client: string, prof: string, service: string, at: string, status: string) => {
    await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${client}, ${service}, ${prof}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 5000, ${status})`;
  };
  const row = async (table: "tenants" | "professionals" | "services" | "clients", values: Record<string, unknown>) =>
    (await admin`insert into ${admin(table)} ${admin(values)} returning id`)[0]!.id as string;

  beforeAll(async () => {
    db = await import("@/db/client");
    core = await import("@/features/clients/core");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    T = await row("tenants", { name: "Salão Quem Atende" });
    svc = await row("services", { tenant_id: T, name: "Unha", duration_min: 60, price_cents: 5000 });
    ana = await row("professionals", { tenant_id: T, display_name: "Ana", position: 0 });
    bia = await row("professionals", { tenant_id: T, display_name: "Bia", position: 1 });
    carla = await row("professionals", { tenant_id: T, display_name: "Carla", position: 2 });
    x = await row("clients", { tenant_id: T, name: "X" });
    y = await row("clients", { tenant_id: T, name: "Y" });
    z = await row("clients", { tenant_id: T, name: "Z" });
    for (const day of ["01", "02", "03"]) await appt(T, x, ana, svc, `2026-09-${day}T13:00:00Z`, "done");
    await appt(T, x, bia, svc, "2026-09-04T13:00:00Z", "done");
    await appt(T, y, bia, svc, "2027-03-01T13:00:00Z", "confirmed");
    await appt(T, z, carla, svc, "2026-09-05T13:00:00Z", "cancelled");

    other = await row("tenants", { name: "Outro salão" });
    const os = await row("services", { tenant_id: other, name: "Unha", duration_min: 60, price_cents: 5000 });
    const op = await row("professionals", { tenant_id: other, display_name: "Duda", position: 0 });
    const oc = await row("clients", { tenant_id: other, name: "De fora" });
    await appt(other, oc, op, os, "2026-09-06T13:00:00Z", "done");
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin.end();
  });

  const rows = () => db.withTenant(T, (tx) => core.clientServeRows(tx));

  it("conta concluídos por profissional, sem cancelados e sem outro salão", async () => {
    const list = (await rows()).map((r) => [r.clientId, r.professionalId, r.done]).sort();
    expect(list).toEqual([[x, ana, 3], [x, bia, 1], [y, bia, 0]].sort());
  });

  it("traz a data do atendimento mais recente como Date", async () => {
    const mine = (await rows()).find((r) => r.clientId === x && r.professionalId === ana)!;
    expect(mine.lastAt).toEqual(new Date("2026-09-03T13:00:00Z"));
  });

  it("filtra por cliente", async () => {
    const only = await db.withTenant(T, (tx) => core.clientServeRows(tx, y));
    expect(only.map((r) => r.clientId)).toEqual([y]);
  });

  it("clientes dela: os mesmos da lista (concluído, agendado ou cadastrado), sem cancelado nem excluído", async () => {
    // W só cadastrado pela Carla; Y já é da Bia por agendamento (não conta duas vezes)
    await row("clients", { tenant_id: T, name: "W", created_by_professional_id: carla });
    await admin`update clients set created_by_professional_id = ${bia} where id = ${y}`;
    const gone = await row("clients", { tenant_id: T, name: "Cliente removida", anonymized_at: new Date() });
    await appt(T, gone, ana, svc, "2026-09-07T13:00:00Z", "done");

    const counts = await db.withTenant(T, (tx) => core.servedCounts(tx));
    expect(Object.fromEntries(counts)).toEqual({ [ana]: 1, [bia]: 2, [carla]: 1 });
  });
});
