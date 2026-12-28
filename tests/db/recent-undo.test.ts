// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { staffAuthor, SYSTEM, type ChangeAuthor } from "@/db/author";
import { slotText } from "@/features/appointment-history/text";
import type { Status } from "@/features/appointments/schema";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Únicos por execução: client_ledger.created_by exige o usuário, e o e-mail dele é único no banco
const CARLA_ID = `u-undo-carla-${Date.now()}`;
const BIA_ID = `u-undo-bia-${Date.now()}`;
const CARLA = staffAuthor({ userId: CARLA_ID, userName: "Carla" });
const DAY_MS = 24 * 3_600_000;

d("desfazer e refazer (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, S: string, C: string, C2: string, ana: string, bia: string, P: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let consumption: typeof import("@/features/consumption/core");
  let deposit: typeof import("@/features/messaging/deposit-send");
  let store: typeof import("@/features/recent-actions/store");
  let undoing: typeof import("@/features/recent-actions/undo");
  let previewing: typeof import("@/features/recent-actions/preview");
  const sfx = Date.now();

  type Tx = import("@/db/client").Tx;
  type Me = Parameters<typeof import("@/features/recent-actions/undo").undoAction>[1];
  const run = <R>(fn: (tx: Tx) => Promise<R>, author: ChangeAuthor = CARLA) => withTenant(T, fn, author);
  const owner = (): Me => ({ tenantId: T, userId: CARLA_ID, role: "owner", professionalId: null });

  // Cada horário num dia próprio. Futuro = dá para avisar o cliente; passado = dá para concluir e marcar falta
  let day = 0;
  const nextDate = (year = 2030) => new Date(Date.UTC(year, 0, 1 + ++day)).toISOString().slice(0, 10);
  const PAST = 2020;
  const at = (date: string, time = "10:00") => new Date(`${date}T${time}:00-03:00`);

  const book = (date = nextDate(), extra: { depositRequestCents?: number; clientId?: string } = {}) =>
    run(async (tx) => {
      const r = await core.insertAppointment(tx, T, {
        clientId: C,
        date,
        time: "10:00",
        serviceIds: [S],
        professionalId: ana,
        ...extra,
      });
      if (!r.ok) throw new Error(`não agendou: ${r.code}`);
      return r.data.id;
    });
  const status = (id: string, next: Status, author: ChangeAuthor = CARLA) =>
    run(async (tx) => {
      const r = await core.setStatus(tx, id, next, new Date(), CARLA_ID);
      if (!r.ok) throw new Error(`não mudou: ${r.code}`);
    }, author);
  const move = (id: string, start: Date, notice: "skip" | "later" = "skip", professionalId?: string) =>
    run(async (tx) => {
      const end = new Date(start.getTime() + 3_600_000);
      const r = await core.moveAppointment(tx, T, id, start, end, notice, undefined, professionalId);
      if (!r.ok) throw new Error(`não moveu: ${r.code}`);
    });
  /** Como a folha de pagamento: grava e deixa o sinal confirmar o horário */
  const pay = (id: string, amountCents?: number, method: "pix" | "dinheiro" = "pix") =>
    run(async (tx) => {
      const wasPending = await core.depositPending(tx, id);
      const r = await core.setPayment(tx, id, { method, amountCents }, CARLA_ID);
      if (!r.ok) throw new Error(`não pagou: ${r.code}`);
      await core.afterPaymentChange(tx, id, wasPending, false);
    });
  /** Sinal com "Avisar o cliente": quem confirma é o envio do recibo, depois, sem autor */
  const paySignalNotifying = (id: string, amountCents: number) =>
    run(async (tx) => {
      const wasPending = await core.depositPending(tx, id);
      await core.setPayment(tx, id, { method: "pix", amountCents }, CARLA_ID);
      await core.afterPaymentChange(tx, id, wasPending, true);
    });
  const sendReceipt = async (id: string) => {
    await admin`update appointments set deposit_notice_at = now() - interval '1 minute' where id = ${id}`;
    const port = { sendText: async () => ({ id: "w" }), sendNotice: async () => ({ id: "w" }) } as unknown as
      Parameters<typeof deposit.sendDueDepositNotices>[2];
    await run((tx) => deposit.sendDueDepositNotices(tx, T, port), SYSTEM);
  };
  const told = (id: string) =>
    admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, delivery)
      values (${T}, ${C}, ${id}, 'out', 'reminder', 'x', 'sent')`;
  const block = (date: string) =>
    admin`insert into blocks (tenant_id, professional_id, starts_at, ends_at)
      values (${T}, null, ${at(date, "10:30")}, ${at(date, "11:30")})`;

  /** A ação mais nova da lista, do tipo pedido */
  const last = async (prefix: "e" | "p" = "e") => {
    const items = await run((tx) => store.loadRecentActions(tx, owner(), new Date()));
    const found = items.find((i) => i.id.startsWith(`${prefix}:`));
    if (!found) throw new Error("nenhuma ação na lista");
    return found.id;
  };
  const undo = (id: string, opts: { notify?: boolean; me?: Me; now?: Date } = {}) =>
    run((tx) => undoing.undoAction(tx, opts.me ?? owner(), id, opts.notify ?? false, opts.now));
  const done = async (id: string, opts: Parameters<typeof undo>[1] = {}) => {
    const r = await undo(id, opts);
    if (!r.ok) throw new Error(`não desfez: ${r.code}`);
    return r.data;
  };

  const appt = async (id: string) =>
    (await admin`select status, starts_at, ends_at, professional_id, paid_at, payment_method, paid_by, cancel_notice_at
      from appointments where id = ${id}`)[0]!;
  const paidCents = (id: string) => run(async (tx) => (await import("@/features/wallet/core")).appointmentPaidCents(tx, id));
  const ledger = (id: string) =>
    admin`select id, kind, amount_cents, method, reason, reverses_id from client_ledger where appointment_id = ${id}
      order by created_at`;
  const eventCount = async (id: string) =>
    (await admin`select count(*)::int as n from appointment_events where appointment_id = ${id}`)[0]!.n as number;
  const stock = async () =>
    (await admin`select coalesce(sum(qty), 0)::int as s from stock_moves where product_id = ${P}`)[0]!.s as number;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    consumption = await import("@/features/consumption/core");
    deposit = await import("@/features/messaging/deposit-send");
    store = await import("@/features/recent-actions/store");
    undoing = await import("@/features/recent-actions/undo");
    previewing = await import("@/features/recent-actions/preview");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    for (const [id, name] of [[CARLA_ID, "Carla"], [BIA_ID, "Bia"]] as const)
      await admin`insert into "user" (id, name, email) values (${id}, ${name}, ${`${id}@t.test`})`;
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Desfazer " + sfx}) returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values (${"Outro Desfazer " + sfx}) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511900000081') returning id`;
    [{ id: C2 }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Nina','+5511900000082') returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Paula',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: P }] =
      await admin`insert into products (tenant_id,name,use_kind) values (${T},'Cola','internal') returning id`;
  });
  beforeEach(async () => {
    await admin`delete from stock_moves where tenant_id = ${T}`;
    await admin`delete from client_ledger where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from blocks where tenant_id = ${T}`;
  });
  afterAll(async () => {
    await admin`delete from stock_moves where tenant_id = ${T}`;
    await admin`delete from client_ledger where tenant_id = ${T}`;
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin`delete from "user" where id in (${CARLA_ID}, ${BIA_ID})`;
    await admin.end();
  });

  it("marcou: cancela sem avisar, e o redoId volta com a situação de antes", async () => {
    const id = await book();
    const r = await done(await last());
    expect(r).toMatchObject({ appointmentId: id, message: "Agendamento de Ana cancelado", send: null });
    expect(await appt(id)).toMatchObject({ status: "cancelled", cancel_notice_at: null });
    expect(await done(r.redoId!)).toMatchObject({ message: "Ana voltou para a agenda" });
    expect(await appt(id)).toMatchObject({ status: "pending_confirmation" });
  });

  it("marcou: o aviso de cancelamento só sai marcado e com mensagem já enviada", async () => {
    const quiet = await book();
    await told(quiet);
    await done(await last());
    expect((await appt(quiet)).cancel_notice_at).toBeNull();

    const warned = await book();
    await told(warned);
    await done(await last(), { notify: true });
    expect((await appt(warned)).cancel_notice_at).not.toBeNull();

    const unknown = await book();
    await done(await last(), { notify: true });
    expect((await appt(unknown)).cancel_notice_at).toBeNull();
  });

  it("marcou com o aviso de cancelamento desligado: diz que a mensagem marcada não sai", async () => {
    await admin`update tenants set cancel_notice = false where id = ${T}`;
    try {
      const warned = await book();
      await told(warned);
      expect(await done(await last(), { notify: true })).toMatchObject({ send: "off" });
      expect((await appt(warned)).cancel_notice_at).toBeNull();

      // Sem mensagem enviada não havia caixa: nada a dizer
      await book();
      expect(await done(await last(), { notify: true })).toMatchObject({ send: null });
    } finally {
      await admin`update tenants set cancel_notice = true where id = ${T}`;
    }
  });

  it("mudou um confirmado sem mensagem: volta o horário e a confirmação, e dá para refazer", async () => {
    const date = nextDate();
    const id = await book(date);
    await status(id, "confirmed", SYSTEM);
    const later = at(nextDate(), "15:00");
    await move(id, later);
    const r = await done(await last(), { notify: true });
    expect(r).toMatchObject({ message: `Ana voltou para ${slotText(at(date))}`, send: null });
    expect(await appt(id)).toMatchObject({ status: "confirmed", starts_at: at(date), ends_at: at(date, "11:00") });
    // Antes do Desfazer o horário novo aguardava confirmação: o Refazer volta a isso
    await done(r.redoId!);
    expect(await appt(id)).toMatchObject({ status: "pending_confirmation", starts_at: later });
  });

  it("mudou com mensagem já enviada: fica aguardando confirmação e só avisa se marcado", async () => {
    const date = nextDate();
    const id = await book(date);
    await status(id, "confirmed", SYSTEM);
    await move(id, at(date, "15:00"));
    await told(id);
    expect(await done(await last(), { notify: true })).toMatchObject({ message: "Ana voltou para 10h", send: "moved" });
    expect(await appt(id)).toMatchObject({ status: "pending_confirmation", starts_at: at(date) });
  });

  it("arraste de confirmado, depois do aviso voltar a aguardar: volta confirmado", async () => {
    const date = nextDate();
    const id = await book(date);
    await status(id, "confirmed", SYSTEM);
    await move(id, at(date, "15:00"), "later");
    await admin`update appointments set status = 'pending_confirmation' where id = ${id}`;
    await done(await last());
    expect(await appt(id)).toMatchObject({ status: "confirmed", starts_at: at(date) });
  });

  it("trocou de profissional: volta para a de antes", async () => {
    const date = nextDate();
    const id = await book(date);
    await move(id, at(date), "skip", bia);
    expect(await done(await last())).toMatchObject({ message: "Ana voltou para a agenda de Paula" });
    expect(await appt(id)).toMatchObject({ professional_id: ana, starts_at: at(date) });
  });

  it("profissional de antes desativada: não volta", async () => {
    const date = nextDate();
    const id = await book(date);
    await move(id, at(date), "skip", bia);
    await admin`update professionals set active = false where id = ${ana}`;
    try {
      expect(await undo(await last())).toMatchObject({ ok: false, code: "UNDO_STALE" });
      expect((await appt(id)).professional_id).toBe(bia);
    } finally {
      await admin`update professionals set active = true where id = ${ana}`;
    }
  });

  it("cancelou: volta com a situação de antes e manda o agendamento só se marcado", async () => {
    const id = await book();
    await status(id, "confirmed", SYSTEM);
    await status(id, "cancelled");
    await told(id);
    expect(await done(await last(), { notify: true })).toMatchObject({ message: "Ana voltou para a agenda", send: "booking" });
    expect((await appt(id)).status).toBe("confirmed");
  });

  it("confirmou: volta a aguardar, e o Refazer confirma de novo", async () => {
    const id = await book();
    await status(id, "confirmed");
    const r = await done(await last());
    expect(r).toMatchObject({ message: "Confirmação de Ana desfeita" });
    expect(r.redoId).toMatch(/^e:/);
    expect((await appt(id)).status).toBe("pending_confirmation");
    await done(r.redoId!);
    expect((await appt(id)).status).toBe("confirmed");
  });

  it("concluiu: reabre, anula o pagamento automático e devolve o estoque", async () => {
    const id = await book(nextDate(PAST));
    await admin`insert into stock_moves (tenant_id, product_id, kind, qty) values (${T}, ${P}, 'purchase', 10)`;
    await status(id, "done");
    await run((tx) =>
      consumption.confirmConsumption(tx, {
        tenantId: T,
        appointmentId: id,
        items: [{ productId: P, qty: 2, kind: "salon", origin: "manual", priceCents: 0 }],
        createdBy: CARLA_ID,
      }),
    );
    expect(await stock()).toBe(8);
    expect(await done(await last())).toMatchObject({ message: "Atendimento de Ana reaberto" });
    expect((await appt(id)).status).toBe("pending_confirmation");
    expect(await paidCents(id)).toBe(0);
    expect(await stock()).toBe(10);
  });

  it("marcou falta: desfaz", async () => {
    const id = await book(nextDate(PAST));
    await status(id, "no_show");
    expect(await done(await last())).toMatchObject({ message: "Falta de Ana desfeita" });
    expect((await appt(id)).status).toBe("pending_confirmation");
  });

  it("reabriu um concluído: volta para concluído", async () => {
    const id = await book(nextDate(PAST));
    await status(id, "done", SYSTEM);
    await status(id, "confirmed");
    expect(await done(await last())).toMatchObject({ message: "Ana voltou para Concluído" });
    expect((await appt(id)).status).toBe("done");
    expect(await paidCents(id)).toBe(10000);
  });

  it("reabriu um cancelado: cancela de novo sem avisar", async () => {
    const id = await book();
    await status(id, "cancelled", SYSTEM);
    await status(id, "pending_confirmation");
    await told(id);
    expect(await done(await last(), { notify: true })).toMatchObject({ message: "Ana voltou para Cancelado", send: null });
    expect(await appt(id)).toMatchObject({ status: "cancelled", cancel_notice_at: null });
  });

  it("sinal que confirmou: desfazer tira os dois, e o redoId grava o mesmo valor e forma", async () => {
    const id = await book(nextDate(), { depositRequestCents: 5000 });
    await pay(id, 5000, "dinheiro");
    expect((await appt(id)).status).toBe("confirmed");
    const r = await done(await last("p"));
    expect(r).toMatchObject({ message: "Pagamento de Ana anulado", send: null });
    expect(r.redoId).toMatch(/^r:/);
    expect((await appt(id)).status).toBe("pending_confirmation");
    expect(await paidCents(id)).toBe(0);

    const again = await done(r.redoId!);
    expect(again).toMatchObject({ message: "Pagamento de Ana refeito", send: null });
    expect(again.redoId).toMatch(/^p:/);
    expect((await appt(id)).status).toBe("confirmed");
    expect(await paidCents(id)).toBe(5000);
    expect((await ledger(id)).at(-1)).toMatchObject({ kind: "payment", amount_cents: 5000, method: "dinheiro" });

    // Segundo toque em Refazer não grava o sinal duas vezes
    expect(await undo(r.redoId!)).toMatchObject({ ok: false, code: "UNDO_STALE" });
    expect(await paidCents(id)).toBe(5000);
    // O refeito é uma ação comum, que também dá para desfazer
    await done(again.redoId!);
    expect(await paidCents(id)).toBe(0);
  });

  it("dois pagamentos: desfazer o segundo mantém o sinal e tira o Pago", async () => {
    const id = await book();
    await pay(id, 3000);
    await pay(id);
    expect((await appt(id)).paid_at).not.toBeNull();
    await done(await last("p"));
    expect(await paidCents(id)).toBe(3000);
    expect(await appt(id)).toMatchObject({ paid_at: null, payment_method: null, paid_by: null });
    expect((await ledger(id)).filter((l) => l.reverses_id)).toMatchObject([{ amount_cents: -7000 }]);
  });

  it("pagamento que já virou crédito não é anulado (o dinheiro contaria duas vezes)", async () => {
    const id = await book();
    await pay(id);
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents)
      values (${T}, ${C}, ${id}, 'credit_in', 4000)`;
    expect(await undo(await last("p"))).toMatchObject({ ok: false, code: "UNDO_STALE" });
    expect((await ledger(id)).filter((l) => l.reverses_id)).toEqual([]);
    expect((await appt(id)).paid_at).not.toBeNull();
  });

  it("refazer: só quem desfez, em 24 h, num horário que aceita pagamento", async () => {
    const id = await book();
    await pay(id, 3000);
    const r = await done(await last("p"));
    const stranger: Me = { ...owner(), userId: BIA_ID };
    expect(await undo(r.redoId!, { me: stranger })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await undo(r.redoId!, { now: new Date(Date.now() + DAY_MS + 60_000) })).toMatchObject({
      ok: false,
      code: "RECENT_UNDO_EXPIRED",
    });
    await status(id, "cancelled", SYSTEM);
    expect(await undo(r.redoId!)).toMatchObject({ ok: false, code: "UNDO_STALE" });
    expect(await paidCents(id)).toBe(0);
  });

  it("dois toques juntos: só um vale", async () => {
    const id = await book();
    const action = await last();
    const results = await Promise.all([undo(action), undo(action)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ code: "UNDO_STALE" });
    expect(await eventCount(id)).toBe(2);
  });

  it("bloqueio por cima do horário antigo: não volta e nada muda", async () => {
    const date = nextDate();
    const moved = await book(date);
    await move(moved, at(date, "15:00"));
    const moveAction = await last();
    await block(date);
    expect(await undo(moveAction)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect((await appt(moved)).starts_at).toEqual(at(date, "15:00"));

    const date2 = nextDate();
    const gone = await book(date2);
    await status(gone, "cancelled");
    const cancelAction = await last();
    await block(date2);
    const events = await eventCount(gone);
    expect(await undo(cancelAction)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect((await appt(gone)).status).toBe("cancelled");
    expect(await eventCount(gone)).toBe(events);
  });

  it("outro cliente no lugar: não volta", async () => {
    const date = nextDate();
    const id = await book(date);
    await status(id, "cancelled");
    const action = await last();
    await book(date, { clientId: C2 });
    expect(await undo(action)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  it("sem acesso hoje, de outra pessoa, de outro salão e fora do prazo", async () => {
    const id = await book();
    const action = await last();
    expect(await undo(action, { me: { ...owner(), userId: BIA_ID } })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(
      await withTenant(other, (tx) => undoing.undoAction(tx, { ...owner(), tenantId: other }, action, false), CARLA),
    ).toMatchObject({ ok: false, code: "NOT_FOUND" });
    const [{ created_at }] = await admin`select created_at from appointment_events where appointment_id = ${id}`;
    expect(await undo(action, { now: new Date(created_at.getTime() + DAY_MS + 1000) })).toMatchObject({
      ok: false,
      code: "RECENT_UNDO_EXPIRED",
    });
    await admin`update appointments set professional_id = ${bia} where id = ${id}`;
    const professional: Me = { ...owner(), role: "professional", professionalId: ana };
    expect(await undo(action, { me: professional })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect((await appt(id)).status).toBe("pending_confirmation");
  });

  it("sinal com aviso, confirmado depois pelo envio: desfazer volta a aguardar, e o Refazer confirma", async () => {
    const id = await book(nextDate(), { depositRequestCents: 5000 });
    await paySignalNotifying(id, 5000);
    await sendReceipt(id);
    expect((await appt(id)).status).toBe("confirmed");
    const r = await done(await last("p"));
    expect((await appt(id)).status).toBe("pending_confirmation");
    expect(await paidCents(id)).toBe(0);
    await done(r.redoId!);
    expect((await appt(id)).status).toBe("confirmed");
    expect(await paidCents(id)).toBe(5000);
  });

  it("pagamento e depois concluído: não desfaz", async () => {
    const id = await book(nextDate(PAST));
    await pay(id, 3000);
    const payment = await last("p");
    await status(id, "done", SYSTEM);
    expect(await undo(payment)).toMatchObject({ ok: false, code: "UNDO_STALE" });
    expect(await paidCents(id)).toBe(10000);
  });

  it("sessão do pacote não esconde o pagamento que virou crédito", async () => {
    const id = await book();
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, sessions, amount_cents)
      values (${T}, ${C}, ${id}, 'session_reserve', 1, 5000)`;
    // setPayment: preço 10000, a sessão cobre 5000 e conta como pago. "Tudo" grava 10000 - 5000 = 5000 em dinheiro.
    // Depois do credit_in: pago = 5000 + 5000 - 5000 = 5000. Sem o dinheiro, 0; fora a sessão, -5000 (recusa)
    await pay(id, 10000, "dinheiro");
    // O extra saiu do atendimento: o que foi pago por ele virou crédito
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents)
      values (${T}, ${C}, ${id}, 'credit_in', 5000)`;
    expect(await undo(await last("p"))).toMatchObject({ ok: false, code: "UNDO_STALE" });
    expect((await ledger(id)).filter((l) => l.reverses_id)).toEqual([]);
  });

  it("horário pago: desfazer Marcou e Cancelou acerta o extrato", async () => {
    const booked = await book();
    await pay(booked, 3000);
    const r = await done(await last());
    expect((await ledger(booked)).at(-1)).toMatchObject({ kind: "credit_in", amount_cents: 3000 });
    await done(r.redoId!);
    expect((await ledger(booked)).at(-1)).toMatchObject({ kind: "credit_in", amount_cents: -3000 });
    expect(await paidCents(booked)).toBe(3000);

    const gone = await book();
    await pay(gone, 3000);
    await status(gone, "cancelled");
    await done(await last());
    expect((await appt(gone)).status).toBe("pending_confirmation");
    expect(await paidCents(gone)).toBe(3000);
    expect((await ledger(gone)).map((l) => l.amount_cents)).toEqual([3000, 3000, -3000]);
  });

  it("horário com pedido de troca que foi movido: não desfaz", async () => {
    const date = nextDate();
    const id = await book(date);
    await admin`update appointments set status = 'reschedule_requested' where id = ${id}`;
    await move(id, at(date, "15:00"));
    expect(await undo(await last())).toMatchObject({ ok: false, code: "UNDO_STALE" });
    expect((await appt(id)).starts_at).toEqual(at(date, "15:00"));
  });

  it("marcar pagamento e Desfazer ao mesmo tempo: a trava do salão põe um depois do outro", async () => {
    const id = await book();
    await pay(id, 3000);
    const action = await last("p");
    const { lockTenant } = await import("@/features/blocks/core");
    const [undone] = await Promise.all([
      undo(action),
      // Como o updatePayment: trava o salão antes de ler
      run(async (tx) => {
        await lockTenant(tx, T);
        await core.setPayment(tx, id, { method: "pix", amountCents: 6000 }, CARLA_ID);
      }),
    ]);
    // Desfazer antes: o pagamento grava os 6000 inteiros. Depois: o sinal sai e ficam os 3000 da diferença
    expect(undone.ok).toBe(true);
    expect([3000, 6000]).toContain(await paidCents(id));
    expect((await ledger(id)).filter((l) => l.reverses_id)).toMatchObject([{ amount_cents: -3000 }]);
  });

  it("anular o sinal: a linha 'voltou para aguardando' não desfaz, e o Refazer do pagamento segue", async () => {
    const id = await book(nextDate(), { depositRequestCents: 5000 });
    await pay(id, 5000);
    const r = await done(await last("p"));
    const back = await last();
    expect(await undo(back)).toMatchObject({ ok: false, code: "UNDO_STALE" });
    expect((await appt(id)).status).toBe("pending_confirmation");
    await done(r.redoId!);
    expect((await appt(id)).status).toBe("confirmed");
  });

  it("cancelado de profissional desativada não volta", async () => {
    const id = await book();
    await status(id, "cancelled");
    const action = await last();
    await admin`update professionals set active = false where id = ${ana}`;
    try {
      expect(await undo(action)).toMatchObject({ ok: false, code: "UNDO_STALE" });
      expect((await appt(id)).status).toBe("cancelled");
    } finally {
      await admin`update professionals set active = true where id = ${ana}`;
    }
  });

  it("o que sobra ainda cobre o atendimento: continua pago", async () => {
    const id = await book();
    await pay(id);
    // Um segundo lançamento igual (pagamento em duplicidade), de outra transação
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, method, created_by)
      values (${T}, ${C}, ${id}, 'payment', 10000, 'pix', ${CARLA_ID})`;
    await done(await last("p"));
    expect(await paidCents(id)).toBe(10000);
    expect((await appt(id)).paid_at).not.toBeNull();
  });

  it.each([
    ["sent", true],
    ["failed", false],
  ])("desfazer sem avisar, lembrete %s na janela: conta como enviado = %s", async (delivery, quiet) => {
    // Amanhã (dentro das 24 h do 1º aviso), numa hora que não esbarra nos outros testes
    const start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 12 * 3_600_000);
    const id = await book();
    await admin`update appointments set starts_at = ${start}, ends_at = ${new Date(start.getTime() + 3_600_000)}
      where id = ${id}`;
    await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, delivery, created_at)
      values (${T}, ${C}, ${id}, 'out', 'reminder', 'x', ${delivery}, now() - interval '1 day')`;
    await move(id, new Date(start.getTime() + 2 * 3_600_000));
    await done(await last());
    const [a] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(a!.reminder_sent_at !== null).toBe(quiet);
  });

  it("dois toques juntos em Refazer: grava um pagamento só", async () => {
    const id = await book();
    await pay(id, 3000);
    const r = await done(await last("p"));
    const results = await Promise.all([undo(r.redoId!), undo(r.redoId!)]);
    expect(results.filter((x) => x.ok)).toHaveLength(1);
    expect(await paidCents(id)).toBe(3000);
  });

  it("concluir com o autor: entra na lista de quem concluiu", async () => {
    const id = await book(nextDate(PAST));
    const { concludeWithProducts } = await import("@/features/consumption/conclude");
    await run((tx) => concludeWithProducts(tx, { tenantId: T, appointmentId: id, lines: [], userId: CARLA_ID }));
    const [e] = await admin`select author_kind, author_user_id from appointment_events where appointment_id = ${id}
      and kind = 'done'`;
    expect(e).toMatchObject({ author_kind: "staff", author_user_id: CARLA_ID });
  });

  it("desfazer Marcou de um horário pago diz para onde foi o dinheiro", async () => {
    const id = await book();
    await pay(id, 3000);
    const r = await done(await last());
    expect(r.message).toContain("virou crédito do cliente");
  });

  it.each(["cancelled", "no_show"] as const)("de %s direto para concluído: o dinheiro conta uma vez", async (lost) => {
    const id = await book(nextDate(PAST));
    await pay(id, 3000);
    await status(id, lost);
    await status(id, "done");
    expect(await paidCents(id)).toBe(10000);
    const rows = await ledger(id);
    const money = rows.filter((l) => l.kind === "payment").reduce((s, l) => s + l.amount_cents, 0);
    expect(money).toBe(10000);
  });

  it("cancelado com sessão de pacote e concluído: a sessão cobre e não vira pagamento em dinheiro", async () => {
    const id = await book(nextDate(PAST));
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, sessions, amount_cents)
      values (${T}, ${C}, ${id}, 'session_reserve', 1, 10000)`;
    await status(id, "cancelled");
    await status(id, "done");
    expect(await paidCents(id)).toBe(10000);
    expect((await ledger(id)).filter((l) => l.kind === "payment")).toEqual([]);
  });

  it("crédito do cancelamento já usado: a lista trava e o toque recusa; devolvido o uso, volta", async () => {
    const id = await book();
    await pay(id, 3000);
    await status(id, "cancelled");
    const action = await last();
    // Agendar usa o crédito sozinho
    const next = await book();
    const items = await run((tx) => store.loadRecentActions(tx, owner(), new Date()));
    expect(items.find((i) => i.id === action)).toMatchObject({ blocked: "Crédito já usado" });
    expect(await undo(action)).toMatchObject({ ok: false, code: "CREDIT_SPENT" });
    expect((await appt(id)).status).toBe("cancelled");
    // Cancelar o segundo devolve o crédito: o primeiro pode voltar
    await status(next, "cancelled");
    await done(action);
    expect(await paidCents(id)).toBe(3000);
  });

  it("o resumo diz o efeito sem gravar nada", async () => {
    const id = await book();
    await pay(id, 4000);
    const [action, events, moves] = [await last("p"), await eventCount(id), await ledger(id)];
    const before = await appt(id);
    const r = await run((tx) => previewing.previewUndo(tx, owner(), action));
    if (!r.ok) throw new Error(r.code);
    expect(r.data.kind).toBe("payment");
    expect(r.data.before.paidCents - r.data.after.paidCents).toBe(4000);
    expect(await appt(id)).toEqual(before);
    expect(await eventCount(id)).toBe(events);
    expect(await ledger(id)).toEqual(moves);
  });

  it("o selo do resumo vale uma vez: se o horário mudou, nada é feito", async () => {
    const id = await book();
    const action = await last();
    const r = await run((tx) => previewing.previewUndo(tx, owner(), action));
    if (!r.ok) throw new Error(r.code);
    expect(r.data.after.status).toBe("cancelled");
    expect((await appt(id)).status).not.toBe("cancelled");

    await pay(id, 4000);
    const stale = await run((tx) => previewing.undoSeen(tx, owner(), action, false, r.data.selo));
    expect(stale).toEqual({ ok: false, code: "CHANGED" });
    expect((await appt(id)).status).not.toBe("cancelled");

    const again = await book();
    const fresh = await last();
    const ok = await run((tx) => previewing.previewUndo(tx, owner(), fresh));
    if (!ok.ok) throw new Error(ok.code);
    const done = await run((tx) => previewing.undoSeen(tx, owner(), fresh, false, ok.data.selo));
    expect(done.ok).toBe(true);
    expect((await appt(again)).status).toBe("cancelled");
  });
});
