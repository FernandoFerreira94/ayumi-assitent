// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-14"; // terça
const at = (date: string, time: string) => `${date} ${time}-03`;

d("loadFreeSlots (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let loadFreeSlots: typeof import("@/features/hours/free").loadFreeSlots;
  // "agora" bem antes do dia testado: nada some por já ter passado
  const EARLY = new Date("2030-05-01T12:00:00-03:00");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ loadFreeSlots } = await import("@/features/hours/free"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Vagas') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977774444') returning id`;
    // só terça (2) aberta, 09:00-12:00
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${T},2,'09:00','12:00')`;
  });
  afterAll(async () => admin.end());

  const clear = async () => {
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from blocks where tenant_id = ${T}`;
  };
  const appt = (time: string, endTime: string, status = "confirmed") =>
    admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${T},${cli},${svc},8000,${at(DATE, time)}::timestamptz,${at(DATE, endTime)}::timestamptz,${at(DATE, endTime)}::timestamptz,${status})`;
  const block = (time: string, endTime: string) =>
    admin`insert into blocks (tenant_id,starts_at,ends_at) values (${T},${at(DATE, time)}::timestamptz,${at(DATE, endTime)}::timestamptz)`;
  const load = (now: Date, from = DATE, days = 1) =>
    withTenant(T, (tx) => loadFreeSlots(tx, { from, days, durationMin: 60, now }));

  it("tira agendamento e bloqueio do expediente", async () => {
    await clear();
    await appt("10:00", "11:00");
    await block("11:00", "11:30");
    expect(await load(EARLY)).toEqual([{ date: DATE, times: ["09:00"] }]);
  });

  it("agendamento cancelado não ocupa", async () => {
    await clear();
    await appt("10:00", "11:00", "cancelled");
    expect(await load(EARLY)).toEqual([{ date: DATE, times: ["09:00", "09:30", "10:00", "10:30", "11:00"] }]);
  });

  it("dia fechado não aparece", async () => {
    await clear();
    expect(await load(EARLY, "2030-05-15")).toEqual([]); // quarta, sem expediente
  });

  it("horário que já passou hoje sai", async () => {
    await clear();
    const r = await load(new Date(`${DATE}T09:10:00-03:00`));
    expect(r[0].times).not.toContain("09:00");
    expect(r[0].times[0]).toBe("09:30");
  });

  it("com duas profissionais, cada uma tem as próprias vagas e o bloqueio do salão vale para as duas", async () => {
    await clear();
    const [{ id: ana }] = await admin`select first_professional_of(${T}) as id`;
    const [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',9) returning id`;
    await admin`insert into working_hours (tenant_id,professional_id,weekday,opens,closes) values (${T},${bia},2,'09:00','12:00')`;
    await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${T},${cli},${svc},${bia},8000,${at(DATE, "09:00")}::timestamptz,${at(DATE, "10:00")}::timestamptz,${at(DATE, "10:00")}::timestamptz,'confirmed')`;
    await block("11:00", "12:00");

    // o atendimento da Bia não ocupa a agenda padrão (a da Ana)
    expect(await load(EARLY)).toEqual([{ date: DATE, times: ["09:00", "09:30", "10:00"] }]);

    const { loadTeamFreeSlots } = await import("@/features/hours/team-slots");
    const team = await withTenant(T, (tx) =>
      loadTeamFreeSlots(tx, { from: DATE, days: 1, durationMin: 60, now: EARLY, professionalIds: [ana, bia] }),
    );
    expect(team).toEqual([
      {
        date: DATE,
        slots: [
          { time: "09:00", free: [ana] },
          { time: "09:30", free: [ana] },
          { time: "10:00", free: [ana, bia] },
        ],
      },
    ]);
  });
});
