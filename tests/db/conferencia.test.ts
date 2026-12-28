// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, todayStr } from "@/lib/dates";

const me = { userId: "", tenantId: "", role: "owner" as "owner" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined })), headers: vi.fn() }));
const sync = vi.fn(async () => "skipped");
vi.mock("@/features/google/server", async (original) => ({
  ...(await original<typeof import("@/features/google/server")>()),
  syncAppointmentSafe: () => sync(),
}));
vi.mock("@/features/messaging/provider", async (original) => ({
  ...(await original<typeof import("@/features/messaging/provider")>()),
  loadWaTenant: vi.fn(async () => null),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("conferir antes de confirmar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, svc: string, outro: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let actions: typeof import("@/features/appointments/actions");
  let conferir: typeof import("@/features/conferencia/actions").conferirHorario;

  const FUTURO = "2030-06-10";
  const PASSADO = "2020-06-10";

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    actions = await import("@/features/appointments/actions");
    ({ conferirHorario: conferir } = await import("@/features/conferencia/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    const uid = "conferencia-" + Date.now();
    await admin`insert into "user" (id, name, email) values (${uid}, 'Dona', ${uid + "@t.test"})`;
    me.userId = uid;
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Conferência " + Date.now()}) returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values (${"Outro Salão " + Date.now()}) returning id`;
    me.tenantId = T;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,9000) returning id`;
    const [{ id: svc2 }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T2},'Corte',60,9000) returning id`;
    const [{ id: cli2 }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T2},'Bia','+5511977772222') returning id`;
    [{ id: outro }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T2},${cli2},${svc2},${FUTURO + "T09:00:00-03:00"},${FUTURO + "T10:00:00-03:00"},9000,'confirmed') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${T2})`;
    await admin`delete from "user" where id = ${me.userId}`;
    await admin.end();
  });
  beforeEach(async () => {
    Object.assign(me, { role: "owner", professionalId: null });
    sync.mockClear();
  });

  let n = 0;
  /**
   * Atendimento de 9000; `pago` vira um sinal (ou o total) no extrato. Cada um com cliente e dia próprios: o extrato
   * não deixa apagar o horário, e o crédito de um teste não pode pagar o agendamento do outro.
   */
  async function agendar(opts: { passado?: boolean; date?: string; pago?: number; clientId?: string } = {}) {
    n++;
    const [{ id: nova }] = opts.clientId
      ? [{ id: opts.clientId }]
      : await admin`insert into clients (tenant_id,name,phone_e164)
          values (${T},'Ana',${"+55119" + String(90000000 + n)}) returning id`;
    const r = await withTenant(T, (tx) =>
      core.insertAppointment(tx, T, {
        clientId: nova,
        serviceIds: [svc],
        date: opts.date ?? addDays(opts.passado ? PASSADO : FUTURO, n),
        time: "09:00",
        payment: opts.pago ? { method: "pix", amountCents: opts.pago } : null,
      }),
    );
    if (!r.ok) throw new Error(r.code);
    return r.data.id;
  }

  async function resumo(id: string, para: "confirmed" | "cancelled" | "no_show" = "cancelled") {
    const r = await conferir(id, para);
    if (!r.ok) throw new Error(r.code);
    return r.data;
  }

  /** Tudo o que uma mudança de status mexe, lido por fora da RLS. */
  const foto = async (id: string) => ({
    horario: (await admin`select to_jsonb(a) as linha from appointments a where id = ${id}`)[0]!.linha,
    extrato: [...(await admin`select * from client_ledger where tenant_id = ${T} order by created_at, id`)],
    historico: [...(await admin`select * from appointment_events where appointment_id = ${id} order by id`)],
  });
  const inicio = async (id: string) =>
    new Date((await admin`select starts_at from appointments where id = ${id}`)[0]!.starts_at).toISOString();
  /** O mesmo dia do atendimento, para arrastar e editar sem esbarrar nos outros testes. */
  const diaDe = async (id: string) => todayStr(new Date(await inicio(id)));

  it("conferir não grava nada", async () => {
    const id = await agendar({ pago: 3000 });
    const antes = await foto(id);
    for (const para of ["cancelled", "confirmed"] as const) await resumo(id, para);
    expect(await foto(id)).toEqual(antes);
    expect(sync).not.toHaveBeenCalled();
  });

  it("cancelar com antecedência: 3000 pagos viram crédito, igual ao gravado", async () => {
    const id = await agendar({ pago: 3000 });
    const c = await resumo(id);
    expect(c.horario).toMatchObject({
      id,
      clientName: "Ana",
      service: "Unha",
      status: "pending_confirmation",
      priceCents: 9000,
      paidCents: 3000,
      awaitingOwner: false,
      hasPhone: true,
      cancelNoticeOn: true,
    });
    expect(c.wallet).toMatchObject({ toCredit: 3000, retained: 0, sessionBack: false });
    const r = await actions.updateStatus(id, "cancelled", false, c.selo);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.data.wallet).toEqual(c.wallet);
  });

  it("falta: sinal fica conforme Ajustes, igual ao gravado", async () => {
    const id = await agendar({ passado: true, pago: 3000 });
    const c = await resumo(id, "no_show");
    // 30% de 9000 fica para o salão; o resto vira crédito
    expect(c.wallet).toMatchObject({ toCredit: 300, retained: 2700 });
    const r = await actions.updateStatus(id, "no_show", false, c.selo);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.data.wallet).toEqual(c.wallet);

    await admin`update tenants set no_show_keeps_deposit = false where id = ${T}`;
    try {
      const outroDia = await agendar({ passado: true, pago: 3000 });
      expect((await resumo(outroDia, "no_show")).wallet).toMatchObject({ toCredit: 3000, retained: 0 });
    } finally {
      await admin`update tenants set no_show_keeps_deposit = true where id = ${T}`;
    }
  });

  /** Cliente nova (sem telefone) com um pacote de 4 sessões pago. */
  async function comPacote(nome: string) {
    const [{ id: dona }] = await admin`insert into clients (tenant_id,name) values (${T},${nome}) returning id`;
    const packages = await import("@/features/wallet/packages");
    await withTenant(T, async (tx) => {
      const templateId = await packages.createTemplate(tx, T, {
        kind: "sessions",
        name: `4 unhas de ${nome}`,
        serviceIds: [svc],
        sessionsPaid: null,
        sessionsTotal: 4,
        priceCents: 30000,
        startsOn: null,
        endsOn: null,
        maxClients: null,
      });
      const sold = await packages.sellPackage(tx, { tenantId: T, clientId: dona, templateId: templateId!, method: "pix", today: todayStr() });
      if (!sold.ok) throw new Error(sold.reason);
    });
    return dona as string;
  }

  it("pacote: sessionBack true ao cancelar", async () => {
    const dona = await comPacote("Carla");
    const id = await agendar({ clientId: dona, date: addDays(todayStr(), 10) });
    const c = await resumo(id);
    expect(c.horario.hasPhone).toBe(false);
    expect(c.wallet).toMatchObject({ toCredit: 0, retained: 0, sessionBack: true });
    const r = await actions.updateStatus(id, "cancelled", false, c.selo);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.data.wallet).toEqual(c.wallet);
  });

  it.each([
    ["Dora", true, false, 11],
    ["Elis", false, true, 12],
  ])("falta em sessão de pacote (%s, consome: %s): sessão devolvida: %s", async (nome, consome, devolve, dias) => {
    const dona = await comPacote(nome);
    const id = await agendar({ clientId: dona, date: addDays(todayStr(), dias) });
    // A sessão é reservada ao agendar; depois o horário vai para o passado para poder marcar falta
    await admin`update appointments set starts_at = starts_at - interval '10 years', ends_at = ends_at - interval '10 years'
      where id = ${id}`;
    await admin`update tenants set no_show_uses_session = ${consome} where id = ${T}`;
    try {
      const c = await resumo(id, "no_show");
      expect(c.horario.temPacote).toBe(true);
      expect(c.wallet).toMatchObject({ toCredit: 0, retained: 0, sessionBack: devolve });
      const r = await actions.updateStatus(id, "no_show", false, c.selo);
      expect(r).toMatchObject({ ok: true });
      if (r.ok) expect(r.data.wallet).toEqual(c.wallet);
      expect(await admin`select 1 from client_ledger where appointment_id = ${id} and kind = 'session_return'`).toHaveLength(
        devolve ? 1 : 0,
      );
    } finally {
      await admin`update tenants set no_show_uses_session = true where id = ${T}`;
    }
  });

  it("concluído que vira falta: a baixa do resumo é a anulada; o sinal segue a regra", async () => {
    const id = await agendar({ passado: true, pago: 3000 });
    expect(await actions.updateStatus(id, "done")).toMatchObject({ ok: true });
    const c = await resumo(id, "no_show");
    expect(c.horario).toMatchObject({ status: "done", paidCents: 9000, baixaCents: 6000, temPacote: false });
    expect(c.wallet).toMatchObject({ toCredit: 300, retained: 2700 });
    expect(await actions.updateStatus(id, "no_show", false, c.selo)).toMatchObject({ ok: true });
    const [{ total }] = await admin`select sum(amount_cents)::int as total from client_ledger
      where appointment_id = ${id} and reason = 'Saiu de concluído'`;
    expect(total).toBe(-6000);
  });

  it("concluído com baixa automática: wallet null", async () => {
    const id = await agendar({ passado: true });
    expect(await actions.updateStatus(id, "done")).toMatchObject({ ok: true });
    const c = await resumo(id);
    expect(c.horario).toMatchObject({ status: "done", paidCents: 9000, baixaCents: 9000 });
    // A baixa do concluir é anulada antes do acerto: nada dela vira crédito
    expect(c.wallet).toBeNull();
    expect(await actions.updateStatus(id, "cancelled", false, c.selo)).toMatchObject({ ok: true, data: { wallet: null } });
    expect(await admin`select 1 from client_ledger where appointment_id = ${id} and kind = 'credit_in'`).toHaveLength(0);
  });

  it("sinal pago depois do resumo: CHANGED e nada muda", async () => {
    const id = await agendar();
    const c = await resumo(id);
    await withTenant(T, (tx) => core.setPayment(tx, id, { method: "pix", amountCents: 3000 }));
    const antes = await foto(id);
    expect(await actions.updateStatus(id, "cancelled", false, c.selo)).toMatchObject({ ok: false, code: "CHANGED" });
    expect(await foto(id)).toEqual(antes);
    expect(sync).not.toHaveBeenCalled();
  });

  it("horário movido depois do resumo: CHANGED em cancelar, arrastar e editar", async () => {
    const id = await agendar();
    const c = await resumo(id);
    const dia = await diaDe(id);
    expect(await actions.rescheduleAppointment(id, dia, "14:00", 60)).toMatchObject({ ok: true });
    const antes = await foto(id);
    const velho = c.horario.startsAt;
    expect(await actions.updateStatus(id, "cancelled", false, c.selo)).toMatchObject({ ok: false, code: "CHANGED" });
    expect(
      await actions.rescheduleAppointment(id, dia, "16:00", 60, false, undefined, false, undefined, velho),
    ).toMatchObject({ ok: false, code: "CHANGED" });
    expect(
      await actions.editAppointmentAction({ id, serviceId: svc, date: dia, time: "16:00", seenStart: velho }),
    ).toMatchObject({ ok: false, code: "CHANGED" });
    expect(await foto(id)).toEqual(antes);
  });

  it("com o começo que ainda vale, arrastar e editar seguem", async () => {
    const id = await agendar();
    const dia = await diaDe(id);
    expect(
      await actions.rescheduleAppointment(id, dia, "14:00", 60, false, undefined, false, undefined, await inicio(id)),
    ).toMatchObject({ ok: true, data: { moved: true } });
    expect(
      await actions.editAppointmentAction({ id, serviceId: svc, date: dia, time: "16:00", seenStart: await inicio(id) }),
    ).toMatchObject({ ok: true });
    expect(await inicio(id)).toBe(new Date(`${dia}T16:00:00-03:00`).toISOString());
  });

  it("falta com o horário movido para o futuro: CHANGED, não NO_SHOW_TOO_EARLY", async () => {
    const id = await agendar({ passado: true });
    const c = await resumo(id, "no_show");
    await admin`update appointments set starts_at = starts_at + interval '10 years', ends_at = ends_at + interval '10 years'
      where id = ${id}`;
    const antes = await foto(id);
    expect(await actions.updateStatus(id, "no_show", false, c.selo)).toMatchObject({ ok: false, code: "CHANGED" });
    expect(await foto(id)).toEqual(antes);
  });

  it("cliente trocada depois do resumo: CHANGED, nada muda nem é avisado", async () => {
    const id = await agendar();
    const c = await resumo(id);
    const [{ id: nova }] = await admin`insert into clients (tenant_id,name,phone_e164)
      values (${T},'Bruna','+5511977773333') returning id`;
    await admin`update appointments set client_id = ${nova} where id = ${id}`;
    const antes = await foto(id);
    expect(await actions.updateStatus(id, "cancelled", true, c.selo)).toMatchObject({ ok: false, code: "CHANGED" });
    // inclui `cancel_notice_at`: nenhum aviso fica na fila
    expect(await foto(id)).toEqual(antes);
    expect(sync).not.toHaveBeenCalled();
  });

  it("só o profissional trocado depois do resumo: CHANGED", async () => {
    const id = await agendar();
    const c = await resumo(id);
    const [{ professional_id: p1 }] = await admin`select professional_id from appointments where id = ${id}`;
    const [{ id: p2 }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T}, 'Eva', 4) returning id`;
    try {
      await admin`update appointments set professional_id = ${p2} where id = ${id}`;
      const antes = await foto(id);
      expect(await actions.updateStatus(id, "cancelled", false, c.selo)).toMatchObject({ ok: false, code: "CHANGED" });
      expect(await foto(id)).toEqual(antes);
    } finally {
      await admin`update appointments set professional_id = ${p1} where id = ${id}`;
      await admin`delete from professionals where id = ${p2}`;
    }
  });

  it("ensaio de concluído com consumo de produto não deixa rastro", async () => {
    const consumo = await import("@/features/consumption/core");
    const [{ id: produto }] = await admin`insert into products (tenant_id,name,use_kind,price_cents) values (${T},'Óleo','both',4500) returning id`;
    await admin`insert into stock_moves (tenant_id,product_id,kind,qty) values (${T},${produto},'purchase',10)`;
    const id = await agendar({ passado: true });
    expect(await actions.updateStatus(id, "done")).toMatchObject({ ok: true });
    await withTenant(T, (tx) =>
      consumo.confirmConsumption(tx, {
        tenantId: T,
        appointmentId: id,
        items: [{ productId: produto, qty: 1, kind: "salon", origin: "manual", priceCents: 0 }],
        createdBy: me.userId,
      }),
    );
    const estoque = async () => ({
      movimentos: [...(await admin`select * from stock_moves where product_id = ${produto} order by created_at, id`)],
      usados: [...(await admin`select * from appointment_products where appointment_id = ${id}`)],
    });
    const antes = { ...(await foto(id)), ...(await estoque()) };
    expect(antes.movimentos).toHaveLength(2);
    await resumo(id);
    expect({ ...(await foto(id)), ...(await estoque()) }).toEqual(antes);
  });

  it("sem selo (Desfazer): funciona como hoje", async () => {
    const id = await agendar({ pago: 3000 });
    expect(await actions.updateStatus(id, "cancelled")).toMatchObject({ ok: true, data: { wallet: { toCredit: 3000 } } });
    expect(await actions.updateStatus(id, "confirmed")).toMatchObject({ ok: true });
    const dia = await diaDe(id);
    expect(await actions.rescheduleAppointment(id, dia, "14:00", 60)).toMatchObject({ ok: true });
    expect(await actions.rescheduleAppointment(id, dia, "09:00", 60, false, undefined, true)).toMatchObject({ ok: true });
  });

  it("um profissional ativo: professional null; dois: o nome", async () => {
    const id = await agendar();
    expect((await resumo(id)).horario.professional).toBeNull();
    const [{ id: p2 }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T}, 'Bia', 2) returning id`;
    const [{ professional_id: p1 }] = await admin`select professional_id from appointments where id = ${id}`;
    try {
      await admin`update appointments set professional_id = ${p2} where id = ${id}`;
      expect((await resumo(id)).horario.professional).toBe("Bia");
    } finally {
      await admin`update appointments set professional_id = ${p1} where id = ${id}`;
      await admin`delete from professionals where id = ${p2}`;
    }
  });

  it("profissional não confere horário de outra: FORBIDDEN; outro salão: NOT_FOUND", async () => {
    const id = await agendar();
    const [{ id: p2 }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T}, 'Duda', 3) returning id`;
    try {
      Object.assign(me, { role: "professional", professionalId: p2 });
      expect(await conferir(id, "cancelled")).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await conferir(outro, "cancelled")).toMatchObject({ ok: false, code: "NOT_FOUND" });
      Object.assign(me, { role: "owner", professionalId: null });
      expect(await conferir(outro, "cancelled")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    } finally {
      await admin`delete from professionals where id = ${p2}`;
    }
  });
  it("status que não permite mais a mudança: CHANGED, sem oferecer de novo", async () => {
    const id = await agendar({ pago: 3000 });
    await admin`update appointments set status = 'confirmed' where id = ${id}`;
    expect(await conferir(id, "confirmed")).toMatchObject({ ok: false, code: "CHANGED" });
    for (const status of ["cancelled", "no_show"]) {
      await admin`update appointments set status = ${status} where id = ${id}`;
      for (const para of ["confirmed", "cancelled", "no_show"] as const)
        expect(await conferir(id, para)).toMatchObject({ ok: false, code: "CHANGED" });
    }
    await admin`update appointments set status = 'done' where id = ${id}`;
    expect(await conferir(id, "confirmed")).toMatchObject({ ok: false, code: "CHANGED" });
    expect(await conferir(id, "cancelled")).toMatchObject({ ok: true });
  });

  it("quem pediu SAIR: o resumo sabe e o cancelar não diz que avisou", async () => {
    const id = await agendar();
    await admin`update clients set opted_out_at = now() where id = (select client_id from appointments where id = ${id})`;
    expect((await resumo(id)).horario.optedOut).toBe(true);
    expect(await actions.updateStatus(id, "cancelled", true)).toMatchObject({ ok: true, data: { told: false } });
  });

  it("edição dentro da janela do 1º aviso: o aviso sai mesmo sem marcar", async () => {
    const { conferirEdicao } = await import("@/features/conferencia/actions");
    await admin`update tenants set first_reminder = true, reminder_hours = 24, reschedule_notice = true where id = ${T}`;
    const id = await agendar();
    const perto = new Date(Date.now() + 3 * 3600_000);
    const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(perto);
    expect(await conferirEdicao(id, todayStr(perto), hora)).toMatchObject({ ok: true, data: { saiSozinho: true, optedOut: false } });
    expect(await conferirEdicao(id, FUTURO, "10:00")).toMatchObject({ ok: true, data: { saiSozinho: false } });
    // Aviso de remarcação desligado: nada sai
    await admin`update tenants set reschedule_notice = false where id = ${T}`;
    expect(await conferirEdicao(id, todayStr(perto), hora)).toMatchObject({ ok: true, data: { saiSozinho: false } });
    await admin`update tenants set reschedule_notice = true where id = ${T}`;
    await admin`update clients set opted_out_at = now() where id = (select client_id from appointments where id = ${id})`;
    expect(await conferirEdicao(id, todayStr(perto), hora)).toMatchObject({ ok: true, data: { saiSozinho: false, optedOut: true } });
  });
});
