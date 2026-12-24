// @vitest-environment node
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Member } from "@/features/push/recipients";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("mudanças da agenda no sino (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, ana: string, bia: string;
  const salon: Record<string, { service: string; client: string; pro: string }> = {};
  let withTenant: typeof import("@/db/client").withTenant;
  let schema: typeof import("@/db/schema");
  let store: typeof import("@/features/appointment-history/store");
  let loadBell: typeof import("@/features/appointment-history/bell").loadAgendaChangeAvisos;
  const sfx = Date.now();
  let day = 0;

  const carla = { kind: "staff", userId: `u-carla-${sfx}`, name: "Carla" } as const;

  /** Horário marcado pela Carla, cada um num dia próprio. */
  const book = async (pro: string, { tenant = T, year = 2030 } = {}) => {
    const startsAt = new Date(Date.UTC(year, 2, ++day, 17));
    const { service, client } = salon[tenant]!;
    return withTenant(
      tenant,
      async (tx) => {
        const [a] = await tx
          .insert(schema.appointments)
          .values({
            tenantId: tenant,
            clientId: client,
            serviceId: service,
            professionalId: pro,
            priceCents: 10000,
            startsAt,
            endsAt: new Date(startsAt.getTime() + 3_600_000),
          })
          .returning({ id: schema.appointments.id });
        return a!.id;
      },
      carla,
    );
  };

  const set = (id: string, values: { status?: "confirmed" | "cancelled"; startsAt?: Date }) =>
    withTenant(
      T,
      (tx) =>
        tx
          .update(schema.appointments)
          .set({ ...values, ...(values.startsAt && { endsAt: new Date(values.startsAt.getTime() + 3_600_000) }) })
          .where(eq(schema.appointments.id, id)),
      carla,
    );

  const age = (id: string, hours: number) =>
    admin`update appointment_events set created_at = now() - make_interval(hours => ${hours}) where appointment_id = ${id}`;

  const list = (tenant = T) => {
    const now = new Date();
    return withTenant(tenant, (tx) => store.listAgendaChanges(tx, now, store.bellChangesSince(now)));
  };
  const ids = async (tenant = T) => (await list(tenant)).map((g) => g.appointmentId);

  /** As linhas do sino como o NotificationBell lê. */
  const bell = (viewer: Member) => loadBell({ ...viewer, tenantId: T }, new Date(), new Set());
  const anaViewer = (): Member => ({ userId: "u-ana", role: "professional", professionalId: ana });
  const line = (id: string) => expect.stringContaining(`agenda-${id}-`);

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    schema = await import("@/db/schema");
    store = await import("@/features/appointment-history/store");
    ({ loadAgendaChangeAvisos: loadBell } = await import("@/features/appointment-history/bell"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    const newSalon = async (name: string) => {
      const [{ id }] = await admin`insert into tenants (name) values (${name + " " + sfx}) returning id`;
      const [{ id: service }] =
        await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${id},'Gel',60,10000) returning id`;
      const [{ id: client }] =
        await admin`insert into clients (tenant_id,name,phone_e164) values (${id},'Lia Souza','+5511900000064') returning id`;
      const [{ id: pro }] =
        await admin`insert into professionals (tenant_id, display_name, position) values (${id},'Ana',0) returning id`;
      salon[id] = { service, client, pro };
      return id as string;
    };
    T = await newSalon("Salão Sino");
    other = await newSalon("Outro Sino");
    ana = salon[T]!.pro;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
  });
  beforeEach(async () => {
    await admin`delete from appointments where tenant_id in (${T}, ${other})`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin.end();
  });

  it("horizonte de 72 h", async () => {
    const recent = await book(ana);
    const old = await book(ana);
    await age(recent, 71);
    await age(old, 73);
    expect(await ids()).toEqual([recent]);
  });

  it("horário que já passou fica fora", async () => {
    await book(ana, { year: 2020 });
    const future = await book(ana);
    expect(await ids()).toEqual([future]);
  });

  it("agrupa por horário, mais nova primeiro, só com o que muda a agenda", async () => {
    const first = await book(ana);
    const second = await book(ana);
    await set(first, { startsAt: new Date(Date.UTC(2030, 5, 1, 17)) });
    await set(second, { status: "confirmed" });
    const groups = await list();
    expect(groups.map((g) => [g.appointmentId, g.rows.map((r) => r.kind)])).toEqual([
      [first, ["created", "moved"]],
      [second, ["created"]],
    ]);
    expect(groups[0]!.client).toEqual({ id: salon[T]!.client, name: "Lia Souza" });
  });

  it("outro salão nunca aparece", async () => {
    const mine = await book(ana);
    const theirs = await book(salon[other]!.pro, { tenant: other });
    expect(await ids()).toEqual([mine]);
    expect(await ids(other)).toEqual([theirs]);
  });

  it("no máximo 10 linhas, contando só as que a pessoa vê", async () => {
    const mine: string[] = [];
    for (let i = 0; i < 12; i++) mine.push(await book(ana));
    // Mais novas, mas de outra agenda: não podem gastar o limite da Ana
    for (let i = 0; i < 3; i++) await book(bia);
    const avisos = await bell(anaViewer());
    expect(avisos.map((a) => a.id)).toEqual(mine.reverse().slice(0, 10).map(line));
  });

  it("linha do sino leva ao dia do horário e volta como nova quando muda de novo", async () => {
    const id = await book(ana);
    await age(id, 1);
    const startsAt = new Date(Date.UTC(2030, 5, 3, 17));
    await set(id, { startsAt });
    await admin`delete from appointment_events where appointment_id = ${id} and kind = 'created'`;
    const [first] = await bell(anaViewer());
    expect(first).toMatchObject({
      id: line(id),
      title: "Horário de Lia mudou",
      hint: expect.stringMatching(/^De .+ para seg\s03\/06\s·\s14h\. Por Carla\.$/),
      href: "/agenda?d=2030-06-03",
      icon: "reschedule",
      tone: "info",
      client: { id: salon[T]!.client, name: "Lia Souza" },
    });

    // O sino guarda o que já foi visto por id e título: outra mudança precisa de outro id
    await set(id, { startsAt: new Date(Date.UTC(2030, 5, 4, 17)) });
    const [again] = await bell(anaViewer());
    expect(again!.title).toBe(first!.title);
    expect(again!.id).not.toBe(first!.id);
  });

  it("remarcado pela cliente num horário do link não ganha segunda linha", async () => {
    const id = await book(ana);
    await admin`update appointments set booked_via = 'public' where id = ${id}`;
    const startsAt = new Date(Date.UTC(2030, 5, 5, 17));
    await withTenant(
      T,
      (tx) =>
        tx
          .update(schema.appointments)
          .set({ startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000) })
          .where(eq(schema.appointments.id, id)),
      { kind: "client_link" },
    );
    const viewer = { ...anaViewer(), tenantId: T };
    expect((await loadBell(viewer, new Date(), new Set())).map((a) => a.id)).toEqual([line(id)]);
    // O sino já mostra este horário na linha do agendamento pelo link
    expect(await loadBell(viewer, new Date(), new Set([id]))).toEqual([]);
  });

  it("entrou e saiu: ícone próprio; cancelado leva ao dia que era", async () => {
    const added = await book(ana);
    expect((await bell(anaViewer()))[0]).toMatchObject({ id: line(added), icon: "calendar" });

    await admin`delete from appointments where id = ${added}`;
    const gone = await book(ana);
    await admin`delete from appointment_events where appointment_id = ${gone}`;
    await set(gone, { status: "cancelled" });
    expect((await bell(anaViewer()))[0]).toMatchObject({
      title: "Horário de Lia foi cancelado",
      icon: "userX",
      href: expect.stringMatching(/^\/agenda\?d=2030-03-\d\d$/),
    });
  });
});
