// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CLIENT_LINK, staffAuthor, SYSTEM, type ChangeAuthor } from "@/db/author";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Únicos por execução: client_ledger.created_by exige o usuário, e o e-mail dele é único no banco
const CARLA_ID = `u-carla-${Date.now()}`;
const BIA_ID = `u-bia-${Date.now()}`;
const CARLA = staffAuthor({ userId: CARLA_ID, userName: "Carla" });
const BIA = staffAuthor({ userId: BIA_ID, userName: "Bia" });
const OWNER = { userId: CARLA_ID, role: "owner", professionalId: null } as const;
/** Depois de todos os horários do teste, para poder concluir */
const LATER = new Date("2031-01-01T12:00:00-03:00");

d("lista das últimas ações (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, S: string, C: string, C2: string, ana: string, bia: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let wallet: typeof import("@/features/wallet/core");
  let store: typeof import("@/features/recent-actions/store");
  const sfx = Date.now();

  type Tx = import("@/db/client").Tx;
  const run = <R>(fn: (tx: Tx) => Promise<R>, author: ChangeAuthor = CARLA) => withTenant(T, fn, author);

  // Cada horário num dia próprio, para nenhum esbarrar no outro
  let day = 0;
  const nextDate = () => new Date(Date.UTC(2030, 0, 1 + ++day)).toISOString().slice(0, 10);

  const book = (author: ChangeAuthor = CARLA, date = nextDate(), clientId = C, professionalId = ana) =>
    run(async (tx) => {
      const r = await core.insertAppointment(tx, T, { clientId, date, time: "10:00", serviceIds: [S], professionalId });
      if (!r.ok) throw new Error(`não agendou: ${r.code}`);
      return r.data.id;
    }, author);
  const status = (id: string, next: "cancelled" | "done") =>
    run((tx) => core.setStatus(tx, id, next, LATER, CARLA_ID));
  const paid = (id: string, method: "pix" | "dinheiro" | null) =>
    run((tx) => core.setPayment(tx, id, method ? { method } : null, CARLA_ID));
  const list = (me: Parameters<typeof store.loadRecentActions>[1] = OWNER, limit?: number) =>
    run((tx) => store.loadRecentActions(tx, me, new Date(), limit));

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    wallet = await import("@/features/wallet/core");
    store = await import("@/features/recent-actions/store");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    for (const [id, name] of [[CARLA_ID, "Carla"], [BIA_ID, "Bia"]] as const)
      await admin`insert into "user" (id, name, email) values (${id}, ${name}, ${`${id}@t.test`})`;
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Ações " + sfx}) returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values (${"Outro Ações " + sfx}) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Lia Souza','+5511900000071') returning id`;
    [{ id: C2 }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Nina','+5511900000072') returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
  });
  beforeEach(async () => {
    await admin`delete from client_ledger where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from blocks where tenant_id = ${T}`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin`delete from "user" where id in (${CARLA_ID}, ${BIA_ID})`;
    await admin.end();
  });

  it("só vem o que a própria pessoa fez", async () => {
    const mine = await book(CARLA);
    await book(BIA);
    await book(CLIENT_LINK);
    await book(SYSTEM);
    const items = await list();
    expect(items.map((i) => i.appointment?.id)).toEqual([mine]);
    expect(items[0]).toMatchObject({ title: "Marcou Lia Souza", blocked: null, appointment: { dueCents: 10000 } });
  });

  it("profissional não vê ação num horário que passou para outra", async () => {
    const id = await book(CARLA);
    await admin`update appointments set professional_id = ${bia} where id = ${id}`;
    expect(await list({ userId: CARLA_ID, role: "professional", professionalId: ana })).toEqual([]);
    expect(await list()).toMatchObject([{ blocked: "Mudou de novo depois" }]);
  });

  it("recebido ao concluir, pagamento do provedor e anulação não aparecem", async () => {
    const id = await book(CARLA);
    await status(id, "done");
    await run((tx) =>
      wallet.recordPayment(tx, {
        tenantId: T,
        clientId: C,
        appointmentId: id,
        amountCents: 500,
        method: "pix",
        createdBy: CARLA_ID,
        externalId: `mp:${sfx}`,
      }),
    );
    expect((await list()).map((i) => i.id.slice(0, 2))).toEqual(["e:", "e:"]);
  });

  it("pagamento anulado aparece como mudado, e a anulação não entra", async () => {
    const id = await book(CARLA);
    await paid(id, "pix");
    await paid(id, null);
    const payments = (await list()).filter((i) => i.id.startsWith("p:"));
    expect(payments).toMatchObject([{ title: "Recebeu de Lia Souza", blocked: "Mudou de novo depois" }]);
  });

  it("trocar a forma do pagamento = pagamento corrigido", async () => {
    const id = await book(CARLA);
    await paid(id, "pix");
    await paid(id, "dinheiro");
    expect((await list())[0]).toMatchObject({ title: "Recebeu de Lia Souza", blocked: "Pagamento corrigido" });
  });

  it("cancelado com outro cliente no lugar = horário já ocupado", async () => {
    const date = nextDate();
    const id = await book(CARLA, date);
    await status(id, "cancelled");
    await book(BIA, date, C2);
    expect((await list())[0]).toMatchObject({ title: "Cancelou Lia Souza", blocked: "Horário já ocupado" });
  });

  it("cancelado com bloqueio por cima = horário já ocupado", async () => {
    const date = nextDate();
    const id = await book(CARLA, date);
    await status(id, "cancelled");
    await admin`insert into blocks (tenant_id, professional_id, starts_at, ends_at)
      values (${T}, null, ${new Date(`${date}T10:30:00-03:00`)}, ${new Date(`${date}T11:30:00-03:00`)})`;
    expect((await list())[0]).toMatchObject({ blocked: "Horário já ocupado" });
  });

  it("outro salão não vê nada", async () => {
    await book(CARLA);
    expect(await withTenant(other, (tx) => store.loadRecentActions(tx, OWNER, new Date()))).toEqual([]);
  });

  it("limit 1 devolve a mais nova", async () => {
    await book(CARLA);
    const newest = await book(CARLA);
    expect((await list(OWNER, 1)).map((i) => i.appointment?.id)).toEqual([newest]);
  });

  it("findRawAction acha a ação pelo id da lista, só da própria pessoa", async () => {
    const id = await book(CARLA);
    await paid(id, "pix");
    for (const item of await list()) {
      const found = await run((tx) => store.findRawAction(tx, OWNER, item.id));
      expect(found).toMatchObject({ action: { id: item.id }, state: { id } });
      expect(await run((tx) => store.findRawAction(tx, { ...OWNER, userId: BIA_ID }, item.id))).toBeNull();
    }
  });

  it("marcou já pago: o agendamento vem antes do pagamento e continua podendo desfazer", async () => {
    const id = await run(async (tx) => {
      const r = await core.insertAppointment(tx, T, {
        clientId: C,
        date: nextDate(),
        time: "10:00",
        serviceIds: [S],
        professionalId: ana,
        payment: { method: "pix" },
        createdBy: CARLA_ID,
      });
      if (!r.ok) throw new Error(`não agendou: ${r.code}`);
      return r.data.id;
    });
    const items = await list();
    expect(items).toMatchObject([
      { title: "Marcou Lia Souza", blocked: null, cancels: true },
      { title: "Recebeu de Lia Souza", blocked: null, cancels: false },
    ]);
    expect(items.map((i) => i.id.slice(0, 2))).toEqual(["e:", "p:"]);
    expect((await list(OWNER, 1)).map((i) => i.id)).toEqual([items[0]!.id]);
    for (const item of items)
      expect(await run((tx) => store.findRawAction(tx, OWNER, item.id))).toMatchObject({ action: { id: item.id } });

    await paid(id, null);
    expect(await list()).toMatchObject([
      { title: "Marcou Lia Souza", blocked: null },
      { title: "Recebeu de Lia Souza", blocked: "Mudou de novo depois" },
    ]);
  });

  it("sem permissão de registrar pagamento naquele horário, o pagamento não aparece", async () => {
    const ME = { userId: CARLA_ID, role: "professional", professionalId: ana } as const;
    const id = await book(CARLA);
    await paid(id, "pix");
    expect((await list(ME)).map((i) => i.id.slice(0, 2))).toEqual(["p:", "e:"]);
    await admin`update appointments set professional_id = ${bia} where id = ${id}`;
    expect(await list(ME)).toEqual([]);
  });

  it("lote com um horário que passou para outra some para a profissional", async () => {
    const [first, second] = [await book(SYSTEM), await book(SYSTEM)];
    await run(async (tx) => {
      for (const id of [first, second]) await core.setStatus(tx, id, "done", LATER, CARLA_ID);
    });
    const ME = { userId: CARLA_ID, role: "professional", professionalId: ana } as const;
    expect(await list(ME)).toMatchObject([{ title: "Concluiu 2 atendimentos", blocked: "Vários de uma vez" }]);
    await admin`update appointments set professional_id = ${bia} where id = ${second}`;
    expect(await list(ME)).toEqual([]);
    expect(await list()).toMatchObject([{ title: "Concluiu 2 atendimentos" }]);
  });

  it("falta no caminho = horário já ocupado", async () => {
    const date = nextDate();
    const id = await book(CARLA, date);
    await status(id, "cancelled");
    const missed = await book(BIA, date, C2);
    await run((tx) => core.setStatus(tx, missed, "no_show", LATER, BIA_ID), BIA);
    expect((await list())[0]).toMatchObject({ title: "Cancelou Lia Souza", blocked: "Horário já ocupado" });
  });

  it("mensagem que falhou não conta como avisada", async () => {
    const id = await book(CARLA);
    await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, delivery)
      values (${T}, ${C}, ${id}, 'out', 'reminder', 'x', 'failed')`;
    expect((await list())[0]).toMatchObject({ asks: false });
    await admin`update messages set delivery = 'sent' where appointment_id = ${id}`;
    expect((await list())[0]).toMatchObject({ asks: true });
  });

  it("busySpans junta horários vivos, com o intervalo depois, e bloqueios", async () => {
    const date = nextDate();
    const id = await book(CARLA, date);
    const start = new Date(`${date}T09:00:00-03:00`);
    const end = new Date(`${date}T18:00:00-03:00`);
    await admin`insert into blocks (tenant_id, professional_id, starts_at, ends_at)
      values (${T}, ${ana}, ${new Date(`${date}T14:00:00-03:00`)}, ${new Date(`${date}T15:00:00-03:00`)})`;
    const spans = await run((tx) => store.busySpans(tx, [{ start, end, professionalId: ana }]));
    expect(spans).toHaveLength(2);
    expect(spans).toContainEqual(expect.objectContaining({ appointmentId: id, professionalId: ana }));
  });
});
