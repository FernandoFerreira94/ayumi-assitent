// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00");

d("agendamento online: início do cliente (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, svc1: string, svc2: string, client: string;
  let loadClientHome: typeof import("@/features/public-booking/home").loadClientHome;
  let createDevice: typeof import("@/features/public-booking/identity").createDevice;
  let withTenant: typeof import("@/db/client").withTenant;
  let token: string;

  async function appt(status: string, startsIso: string, service: string, price = 10000) {
    const s = new Date(startsIso);
    await admin`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${A}, ${client}, ${service}, ${s}, ${new Date(s.getTime() + 3_600_000)}, ${price}, ${status}::appointment_status)`;
  }

  beforeAll(async () => {
    ({ loadClientHome } = await import("@/features/public-booking/home"));
    ({ createDevice } = await import("@/features/public-booking/identity"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 2 });
    await admin`delete from tenants`;
    [{ id: A }] =
      await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on) values ('Studio Ana', 'inst-a', 'studio-ana', true) returning id`;
    [{ id: svc1 }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Limpeza',60,12000) returning id`;
    [{ id: svc2 }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Massagem',60,9000) returning id`;
  });
  beforeEach(async () => {
    await admin`delete from public_booking_devices`;
    await admin`delete from client_ledger`;
    await admin`delete from appointments`;
    await admin`delete from clients`;
    [{ id: client }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Maria Silva Souza','+5511987654321') returning id`;
    token = await withTenant(A, (tx) => createDevice(tx, A, "+5511987654321", NOW));
  });
  afterAll(async () => {
    await admin.end();
  });

  it("próximo horário e 2 últimas visitas em ordem", async () => {
    await appt("done", "2030-04-01T10:00:00-03:00", svc1, 11000);
    await appt("done", "2030-05-02T10:00:00-03:00", svc2, 9000);
    await appt("done", "2030-05-10T14:00:00-03:00", svc1, 12000);
    await appt("confirmed", "2030-05-20T15:30:00-03:00", svc2);
    await appt("pending_confirmation", "2030-05-17T09:00:00-03:00", svc1);
    const h = await loadClientHome("studio-ana", token, NOW);
    expect(h).toEqual({
      firstName: "Maria",
      next: {
        date: "2030-05-17",
        time: "09:00",
        service: "Limpeza",
        durationMin: 60,
        priceCents: 10000,
        state: "pending",
        asked: null,
        actions: { reschedule: "now", swap: "now", cancel: true },
        depositAtRisk: 0,
      },
      address: null,
      visits: [
        { date: "2030-05-10", service: "Limpeza", serviceId: svc1, priceCents: 12000 },
        { date: "2030-05-02", service: "Massagem", serviceId: svc2, priceCents: 9000 },
      ],
      total: 3,
    });
  });

  it("cancelados e faltas não entram; passado vivo não é próximo", async () => {
    await appt("cancelled", "2030-05-20T10:00:00-03:00", svc1);
    await appt("no_show", "2030-05-01T10:00:00-03:00", svc1);
    await appt("confirmed", "2030-05-01T09:00:00-03:00", svc1);
    await appt("reschedule_requested", "2030-05-25T09:00:00-03:00", svc2);
    const h = await loadClientHome("studio-ana", token, NOW);
    expect(h).toMatchObject({ next: { date: "2030-05-25", service: "Massagem" }, visits: [], total: 0 });
  });

  it("total conta só done", async () => {
    for (let i = 1; i <= 4; i++) await appt("done", `2030-04-0${i}T10:00:00-03:00`, svc1);
    await appt("cancelled", "2030-04-09T10:00:00-03:00", svc1);
    const h = await loadClientHome("studio-ana", token, NOW);
    expect(h!.total).toBe(4);
    expect(h!.visits).toHaveLength(2);
    expect(h!.next).toBeNull();
  });

  it("não devolve id de agendamento", async () => {
    await appt("done", "2030-05-10T14:00:00-03:00", svc1);
    await appt("confirmed", "2030-05-20T15:30:00-03:00", svc1);
    const h = (await loadClientHome("studio-ana", token, NOW))!;
    expect(Object.keys(h).sort()).toEqual(["address", "firstName", "next", "total", "visits"]);
    expect(Object.keys(h.next!).sort()).toEqual([
      "actions",
      "asked",
      "date",
      "depositAtRisk",
      "durationMin",
      "priceCents",
      "service",
      "state",
      "time",
    ]);
    expect(Object.keys(h.visits[0]).sort()).toEqual(["date", "priceCents", "service", "serviceId"]);
  });

  const next = async () => (await loadClientHome("studio-ana", token, NOW))!.next!;
  const soon = "2030-05-20T15:30:00-03:00";

  it.each([
    ["confirmed", "status = 'confirmed'"],
    ["pending", "status = 'pending_confirmation'"],
    ["awaiting", "status = 'pending_confirmation', awaiting_owner = true"],
    ["paying", "status = 'pending_confirmation', public_hold_until = '2030-05-13T12:30:00-03:00'"],
    ["pending", "status = 'pending_confirmation', public_hold_until = '2030-05-13T11:30:00-03:00'"],
    ["asked_reschedule", "status = 'reschedule_requested'"],
    ["asked_cancel", "status = 'reschedule_requested', cancel_asked_at = now()"],
    // perguntamos "cancelar ou remarcar?" e ainda não houve resposta: nada foi pedido
    ["confirmed", "status = 'confirmed', cancel_asked_at = now()"],
  ])("situação %s (%s)", async (state, set) => {
    await appt("confirmed", soon, svc1);
    await admin.unsafe(`update appointments set ${set}`);
    expect((await next()).state).toBe(state);
  });

  it("pedido de remarcar mostra o dia e a hora pedidos", async () => {
    await appt("reschedule_requested", soon, svc1);
    expect((await next()).asked).toBeNull();
    await admin`update appointments set reschedule_pref_date = '2030-05-21', reschedule_pref_time = '10:30'`;
    expect((await next()).asked).toEqual({ date: "2030-05-21", time: "10:30" });
    await admin`update appointments set reschedule_pref_time = null`;
    expect((await next()).asked).toEqual({ date: "2030-05-21", time: null });
    await admin`update appointments set cancel_asked_at = now()`;
    expect((await next()).asked).toBeNull();
  });

  it("sinal em risco: só com valor pago, prazo vencido e salão que fica com o sinal", async () => {
    const pay = () => admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents)
      select tenant_id, client_id, id, 'payment', 3000 from appointments`;
    await appt("confirmed", soon, svc1);
    await pay();
    expect((await next()).depositAtRisk).toBe(0);
    await admin`delete from client_ledger`;
    await admin`delete from appointments`;
    await appt("confirmed", "2030-05-14T09:00:00-03:00", svc1);
    expect((await next()).depositAtRisk).toBe(0);
    await pay();
    expect((await next()).depositAtRisk).toBe(3000);
    await admin`update tenants set late_cancel_keeps_deposit = false`;
    expect((await next()).depositAtRisk).toBe(0);
    await admin`update tenants set late_cancel_keeps_deposit = true`;
  });

  it("troca de serviço: só oferece outro visível, sem sinal e com o mesmo preço da tabela", async () => {
    await appt("confirmed", soon, svc1);
    expect((await next()).actions.swap).toBe("now");
    for (const col of ["public_visible = false", "deposit_required = true", "bookable = false"]) {
      await admin.unsafe(`update services set ${col} where id = '${svc2}'`);
      expect((await next()).actions.swap).toBeNull();
      await admin`update services set public_visible = true, deposit_required = false, bookable = true where id = ${svc2}`;
    }
  });

  it("troca de serviço: preço próprio de quem atende tira o serviço da lista", async () => {
    await appt("confirmed", soon, svc1);
    const [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${A},'Bia',9) returning id`;
    await admin`insert into service_professionals (tenant_id, service_id, professional_id, price_cents)
      select ${A}, ${svc2}, professional_id, 15000 from appointments`;
    expect((await next()).actions.swap).toBeNull();
    await admin`delete from service_professionals`;
    await admin`delete from professionals where id = ${bia}`;
  });

  it("endereço completo vai para o cliente identificado", async () => {
    await admin`update tenants set address = 'Rua das Flores, 430 - Centro' where id = ${A}`;
    expect((await loadClientHome("studio-ana", token, NOW))!.address).toBe("Rua das Flores, 430 - Centro");
    await admin`update tenants set address = null where id = ${A}`;
  });

  it("aparelho inválido ou cliente sem ficha → null", async () => {
    expect(await loadClientHome("studio-ana", "lixo", NOW)).toBeNull();
    const t2 = await withTenant(A, (tx) => createDevice(tx, A, "+5511900000000", NOW));
    expect(await loadClientHome("studio-ana", t2, NOW)).toBeNull();
    expect(await loadClientHome("nao-existe", token, NOW)).toBeNull();
  });
});
