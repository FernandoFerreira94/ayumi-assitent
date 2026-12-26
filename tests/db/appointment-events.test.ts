// @vitest-environment node
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLIENT_LINK, SYSTEM, type ChangeAuthor } from "@/db/author";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const CARLA = { kind: "staff", userId: "u-carla", name: "Carla" } as const;

/** Histórico do horário (0162): a trigger grava cada mudança com o autor que o `withTenant` informou. */
d("histórico de mudanças do horário (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, S: string, C: string, ana: string, bia: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let schema: typeof import("@/db/schema");
  let core: typeof import("@/features/appointments/core");
  const sfx = Date.now();

  // Cada horário num dia próprio, para nenhum esbarrar no outro
  let day = 0;
  const slot = () => {
    const date = new Date(Date.UTC(2030, 0, 1 + ++day)).toISOString().slice(0, 10);
    const startsAt = new Date(`${date}T10:00:00-03:00`);
    return { date, startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000) };
  };

  const insert = async (tx: import("@/db/client").Tx, when: ReturnType<typeof slot>) => {
    const r = await core.insertAppointment(tx, T, {
      clientId: C,
      date: when.date,
      time: "10:00",
      serviceIds: [S],
      professionalId: ana,
    });
    if (!r.ok) throw new Error(`não agendou: ${r.code}`);
    return r.data.id;
  };
  const book = (author?: ChangeAuthor, when = slot()) => withTenant(T, (tx) => insert(tx, when), author);

  const ev = (id: string) => admin`select * from appointment_events where appointment_id = ${id} order by id`;
  const kinds = async (id: string) => (await ev(id)).map((e) => e.kind);

  type Patch = Partial<typeof import("@/db/schema").appointments.$inferInsert>;
  const set = (id: string, patch: Patch, author?: ChangeAuthor) =>
    withTenant(
      T,
      (tx) => tx.update(schema.appointments).set(patch).where(eq(schema.appointments.id, id)),
      author,
    );

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    schema = await import("@/db/schema");
    core = await import("@/features/appointments/core");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Histórico " + sfx}) returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values (${"Outro Histórico " + sfx}) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Lia','+5511900000061') returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin.end();
  });

  it("criar pelo core grava uma linha com autor", async () => {
    const id = await book(CARLA);
    const rows = await ev(id);
    expect(rows).toHaveLength(1);
    expect(rows).toMatchObject([
      {
        kind: "created",
        author_kind: "staff",
        author_user_id: "u-carla",
        author_name: "Carla",
        from_starts_at: null,
        from_professional_id: null,
        from_status: null,
        to_professional_id: ana,
        to_status: "pending_confirmation",
        notified_at: null,
      },
    ]);
  });

  it("sem autor informado = sistema", async () => {
    const id = await book();
    expect(await ev(id)).toMatchObject([
      { kind: "created", author_kind: "system", author_user_id: null, author_name: null },
    ]);
  });

  it("mudar dia e profissional no mesmo update = uma linha moved com os dois lados", async () => {
    const before = slot();
    const id = await book(CARLA, before);
    const after = slot();
    await set(id, { startsAt: after.startsAt, endsAt: after.endsAt, professionalId: bia }, CARLA);
    const rows = await ev(id);
    expect(rows.map((e) => e.kind)).toEqual(["created", "moved"]);
    expect(rows[1]).toMatchObject({
      from_starts_at: before.startsAt,
      to_starts_at: after.startsAt,
      from_professional_id: ana,
      to_professional_id: bia,
    });
  });

  it("só trocar a profissional = professional_changed", async () => {
    const id = await book(CARLA);
    await set(id, { professionalId: bia }, CARLA);
    expect(await kinds(id)).toEqual(["created", "professional_changed"]);
    expect((await ev(id))[1]).toMatchObject({ from_professional_id: ana, to_professional_id: bia });
  });

  it("INSERT e confirmação na mesma transação = só created", async () => {
    const when = slot();
    const id = await withTenant(
      T,
      async (tx) => {
        const created = await insert(tx, when);
        await tx.update(schema.appointments).set({ status: "confirmed" }).where(eq(schema.appointments.id, created));
        return created;
      },
      CLIENT_LINK,
    );
    const rows = await ev(id);
    expect(rows).toHaveLength(1);
    expect(rows).toMatchObject([{ kind: "created", author_kind: "client_link" }]);
  });

  it("confirmar depois = confirmed; confirmado que volta a pendente por remarcação = só moved", async () => {
    const id = await book(CARLA);
    await set(id, { status: "confirmed" }, CARLA);
    expect(await kinds(id)).toEqual(["created", "confirmed"]);
    const after = slot();
    await set(id, { status: "pending_confirmation", startsAt: after.startsAt, endsAt: after.endsAt }, CARLA);
    expect(await kinds(id)).toEqual(["created", "confirmed", "moved"]);
  });

  it("equipe devolve o confirmado a aguardar = resumed; sem autor (reinício do aviso) não registra", async () => {
    const id = await book(CARLA);
    await set(id, { status: "confirmed" }, CARLA);
    await set(id, { status: "pending_confirmation" }, CARLA);
    expect(await kinds(id)).toEqual(["created", "confirmed", "resumed"]);
    expect((await ev(id)).at(-1)).toMatchObject({ from_status: "confirmed", to_status: "pending_confirmation" });
    await set(id, { status: "confirmed" }, CARLA);
    await set(id, { status: "pending_confirmation" });
    await set(id, { status: "confirmed" }, CARLA);
    await set(id, { status: "pending_confirmation" }, SYSTEM);
    expect(await kinds(id)).toEqual(["created", "confirmed", "resumed", "confirmed", "confirmed"]);
  });

  it("confirmado que passa a aguardar trocando de profissional = só professional_changed", async () => {
    const id = await book(CARLA);
    await set(id, { status: "confirmed" }, CARLA);
    await set(id, { status: "pending_confirmation", professionalId: bia }, CARLA);
    expect(await kinds(id)).toEqual(["created", "confirmed", "professional_changed"]);
  });

  it("trocar o cliente de um confirmado volta a aguardar sem registrar nada", async () => {
    const id = await book(CARLA);
    await set(id, { status: "confirmed" }, CARLA);
    const [{ id: next }] = await admin`insert into clients (tenant_id,name,phone_e164)
      values (${T},'Outra','+5511900000069') returning id`;
    await set(id, { status: "pending_confirmation", clientId: next }, CARLA);
    expect(await kinds(id)).toEqual(["created", "confirmed"]);
  });

  it("cancelar = cancelled; desfazer = reopened", async () => {
    const id = await book(CARLA);
    await set(id, { status: "cancelled" }, CARLA);
    await set(id, { status: "pending_confirmation" }, CARLA);
    expect(await kinds(id)).toEqual(["created", "cancelled", "reopened"]);
  });

  it("concluir e reabrir = done e resumed", async () => {
    const id = await book(CARLA);
    await set(id, { status: "done" }, CARLA);
    await set(id, { status: "confirmed" }, CARLA);
    expect(await kinds(id)).toEqual(["created", "done", "resumed"]);
  });

  it("falta = no_show; falta que vira cancelado = cancelled", async () => {
    const id = await book(CARLA);
    await set(id, { status: "no_show" }, CARLA);
    await set(id, { status: "cancelled" }, CARLA);
    expect(await kinds(id)).toEqual(["created", "no_show", "cancelled"]);
  });

  it("concluído direto de cancelado continua reopened", async () => {
    const id = await book(CARLA);
    await set(id, { status: "cancelled" }, CARLA);
    await set(id, { status: "done" }, CARLA);
    expect(await kinds(id)).toEqual(["created", "cancelled", "reopened"]);
  });

  it("pedido do link: staff confirma = approved; staff cancela = refused; sistema cancela = cancelled", async () => {
    const request = async () => {
      const id = await book(CLIENT_LINK);
      await set(id, { awaitingOwner: true }, CLIENT_LINK);
      expect(await kinds(id)).toEqual(["created"]);
      return id;
    };
    const yes = await request();
    await set(yes, { status: "confirmed", awaitingOwner: false }, CARLA);
    expect(await kinds(yes)).toEqual(["created", "approved"]);
    const no = await request();
    await set(no, { status: "cancelled", awaitingOwner: false }, CARLA);
    expect(await kinds(no)).toEqual(["created", "refused"]);
    const expired = await request();
    await set(expired, { status: "cancelled", awaitingOwner: false }, SYSTEM);
    expect(await kinds(expired)).toEqual(["created", "cancelled"]);
  });

  it("mexer em preço, observação ou lembrete não grava nada", async () => {
    const id = await book(CARLA);
    await set(id, { priceCents: 12000 }, CARLA);
    await set(id, { notes: "traz a cor" }, CARLA);
    await set(id, { reminderSentAt: new Date() }, CARLA);
    expect(await kinds(id)).toEqual(["created"]);
  });

  it("conflito de horário (23P01) dentro do savepoint não deixa linha", async () => {
    const taken = slot();
    await book(CARLA, taken);
    const id = await book(CARLA);
    // O core trata o 23P01 num savepoint e a transação de fora segue até o commit
    const r = await withTenant(
      T,
      (tx) => core.moveAppointment(tx, T, id, taken.startsAt, taken.endsAt, "skip"),
      CARLA,
    );
    expect(r).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await kinds(id)).toEqual(["created"]);
  });

  it("o autor não vaza para a transação seguinte", async () => {
    const id = await book(CARLA);
    // Várias rodadas para reusar a conexão que acabou de levar o autor
    for (let i = 0; i < 6; i++) {
      await set(id, { status: "cancelled" }, CARLA);
      await set(id, { status: "pending_confirmation" });
    }
    const undone = (await ev(id)).filter((e) => e.kind === "reopened");
    expect(undone).toHaveLength(6);
    for (const e of undone)
      expect(e).toMatchObject({ author_kind: "system", author_user_id: null, author_name: null });
  });

  it("um salão não lê nem grava histórico do outro", async () => {
    const id = await book(CARLA);
    const { appointmentEvents } = schema;
    const read = (tenant: string) =>
      withTenant(tenant, (tx) =>
        tx.select({ kind: appointmentEvents.kind }).from(appointmentEvents).where(eq(appointmentEvents.appointmentId, id)),
      );
    expect(await read(T)).toEqual([{ kind: "created" }]);
    expect(await read(other)).toEqual([]);
    await expect(
      withTenant(other, (tx) =>
        tx.insert(appointmentEvents).values({
          tenantId: T,
          appointmentId: id,
          kind: "cancelled",
          authorKind: "system",
          toStartsAt: new Date(),
          toStatus: "cancelled",
        }),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    expect(await kinds(id)).toEqual(["created"]);
  });

  it("app_user não apaga nem reescreve o histórico", async () => {
    const id = await book(CARLA);
    const { appointmentEvents } = schema;
    const where = eq(appointmentEvents.appointmentId, id);
    // Drizzle embrulha o erro do Postgres: 42501 = permission denied
    await expect(withTenant(T, (tx) => tx.delete(appointmentEvents).where(where))).rejects.toMatchObject({
      cause: { code: "42501" },
    });
    await expect(
      withTenant(T, (tx) => tx.update(appointmentEvents).set({ kind: "cancelled" }).where(where)),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    // Só a marca do aviso pode mudar
    await withTenant(T, (tx) => tx.update(appointmentEvents).set({ notifiedAt: new Date() }).where(where));
    const rows = await ev(id);
    expect(rows).toMatchObject([{ kind: "created" }]);
    expect(rows[0]!.notified_at).toBeInstanceOf(Date);
  });

  it("excluir o horário leva o histórico; excluir a profissional do banco deixa a linha com null", async () => {
    const [{ id: duda }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Duda',2) returning id`;
    const id = await book(CARLA);
    await set(id, { professionalId: duda }, CARLA);
    await set(id, { professionalId: ana }, CARLA);
    await admin`delete from professionals where id = ${duda}`;
    const rows = await ev(id);
    expect(rows.map((e) => [e.kind, e.from_professional_id, e.to_professional_id])).toEqual([
      ["created", null, ana],
      ["professional_changed", ana, null],
      ["professional_changed", null, ana],
    ]);
    await admin`delete from appointments where id = ${id}`;
    expect(await ev(id)).toHaveLength(0);
  });
});
