// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("agendar pela lista de espera (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, ana: string, bia: string, cli: string, svc: string, entryB: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  const DATE = "2031-04-10";

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    admin = postgres(url!, { max: 1 });
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio Lista Agendar A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio Lista Agendar B') returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Ana','+5511977300001') returning id`;
    [{ id: bia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Bia','+5511977300002') returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${B},'Cli B','+5511977300003') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Corte',60,5000) returning id`;
    [{ id: entryB }] = await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,expires_at)
      values (${B},${cli},${[svc]}::uuid[],'2031-06-01') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${A}, ${B})`;
    await admin.end();
  });

  const entry = async (client: string, status = "waiting") => {
    const [{ id }] = await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,status,expires_at)
      values (${A},${client},${[svc]}::uuid[],${status},'2031-06-01') returning id`;
    return id as string;
  };
  const state = async (id: string) =>
    (await admin`select status, appointment_id from waitlist_entries where id = ${id}`)[0];
  const book = (client: string, time: string, waitlistEntryId?: string) =>
    withTenant(A, (tx) =>
      core.insertAppointment(tx, A, { clientId: client, serviceIds: [svc], date: DATE, time, waitlistEntryId }),
    );

  it("agendar com a entrada deixa ela booked com o atendimento", async () => {
    const id = await entry(ana);
    const r = await book(ana, "09:00", id);
    if (!r.ok) throw new Error(r.code);
    expect(await state(id)).toMatchObject({ status: "booked", appointment_id: r.data.id });
  });

  it("conflito de horário: o agendamento falha e a entrada continua waiting", async () => {
    const id = await entry(bia);
    const r = await book(bia, "09:00", id);
    expect(r).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await state(id)).toMatchObject({ status: "waiting", appointment_id: null });
  });

  it("entrada de outro estúdio não quebra o agendamento nem é marcada", async () => {
    const r = await book(bia, "11:00", entryB);
    expect(r.ok).toBe(true);
    expect(await state(entryB)).toMatchObject({ status: "waiting", appointment_id: null });
  });

  it("entrada que não está waiting não quebra o agendamento nem muda", async () => {
    const id = await entry(ana, "removed");
    const r = await book(ana, "13:00", id);
    expect(r.ok).toBe(true);
    expect(await state(id)).toMatchObject({ status: "removed", appointment_id: null });
  });

  it("agendamento de outra cliente não tira da fila a entrada de quem pediu", async () => {
    const id = await entry(ana);
    const r = await book(bia, "15:00", id);
    expect(r.ok).toBe(true);
    expect(await state(id)).toMatchObject({ status: "waiting", appointment_id: null });
  });
});
