// @vitest-environment node
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AI, CLIENT_LINK, CLIENT_WHATSAPP, staffAuthor, type ChangeAuthor } from "@/db/author";
import { PushGoneError, type PushPayload, type PushPort } from "@/features/push/port";
import type { Role } from "@/features/team/permissions";

const h = vi.hoisted(() => ({ downTenant: "", lookups: [] as string[] }));

vi.mock("@/features/team/membership", async (orig) => {
  const real = await orig<typeof import("@/features/team/membership")>();
  return {
    ...real,
    membersOf: async (t: string) => {
      h.lookups.push(t);
      if (t === h.downTenant) throw new Error("equipe fora");
      return real.membersOf(t);
    },
  };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const at = (iso: string) => new Date(`${iso}:00-03:00`);
const NOW = at("2030-05-14T12:00"); // terça, fora do silêncio
const SLOT = at("2030-05-16T14:00"); // quinta
const hoursAfter = (d: Date, n: number) => new Date(d.getTime() + n * 3_600_000);
const A_MINUTE_AGO = new Date(NOW.getTime() - 60_000);

d("push da mudança que a equipe fez na agenda (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let withTenant: typeof import("@/db/client").withTenant;
  let schema: typeof import("@/db/schema");
  let run: typeof import("@/features/appointment-history/push-run").runAgendaChangePush;
  const sfx = Date.now();
  const users: string[] = [];

  type Salon = { id: string; service: string; client: string; pros: Record<string, string> };
  let salon: Salon, other: Salon;

  let sent: (PushPayload & { to: string })[] = [];
  let broken = new Set<string>();
  const port: PushPort = {
    send: async (sub, payload) => {
      const to = sub.endpoint.split("/").pop()!;
      if (broken.has(to)) throw new Error("aparelho fora");
      if (to === "morto") throw new PushGoneError();
      sent.push({ to, ...payload });
    },
  };
  const who = () => sent.map((s) => s.to).sort();
  const textOf = (to: string) => sent.filter((s) => s.to === to).map((s) => `${s.title} | ${s.body}`);

  const person = (name: string) => `ap-${name}-${sfx}`;
  const staff = (name: string) => staffAuthor({ userId: person(name), userName: name });
  const gerente = () => staff("Gerente");

  const newSalon = async (name: string, pros: string[]): Promise<Salon> => {
    const [{ id }] = await admin`insert into tenants (name) values (${`${name} ${sfx}`}) returning id`;
    const [{ id: service }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${id},'Corte',60,8000) returning id`;
    const [{ id: client }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${id},'Clara Lima','+5511900000066') returning id`;
    const ids: Record<string, string> = {};
    for (const [position, pro] of pros.entries()) {
      const [row] =
        await admin`insert into professionals (tenant_id, display_name, position) values (${id},${pro},${position}) returning id`;
      ids[pro] = row.id;
    }
    return { id, service, client, pros: ids };
  };

  const join = async (s: Salon, name: string, role: Role, professionalId: string | null) => {
    const id = person(name);
    users.push(id);
    await admin`insert into "user" (id, name, email, "createdAt") values (${id}, ${name}, ${id + "@x.com"}, now())`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${id}, ${s.id}, ${role}, ${professionalId})`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${s.id}, ${id}, ${`https://push.test/${name.toLowerCase()}`}, 'p', 'a')`;
  };

  /** A trigger grava a hora real; o teste traz a linha nova para o relógio dele. */
  const stamp = (id: string, when: Date) =>
    admin`update appointment_events set created_at = ${when}
      where appointment_id = ${id} and created_at between now() - interval '1 hour' and now() + interval '1 hour'`;

  type Change = {
    startsAt?: Date;
    professionalId?: string;
    status?: "confirmed" | "cancelled" | "pending_confirmation";
    awaitingOwner?: boolean;
  };
  const endOf = (startsAt: Date) => hoursAfter(startsAt, 1);

  const book = async (
    pro: string,
    { author = gerente(), startsAt = SLOT, when = A_MINUTE_AGO, s = salon, extra = {} as Change } = {},
  ) => {
    const id = await withTenant(
      s.id,
      async (tx) => {
        const [a] = await tx
          .insert(schema.appointments)
          .values({
            tenantId: s.id,
            clientId: s.client,
            serviceId: s.service,
            professionalId: s.pros[pro]!,
            priceCents: 8000,
            status: "confirmed",
            startsAt,
            endsAt: endOf(startsAt),
            ...extra,
          })
          .returning({ id: schema.appointments.id });
        return a!.id;
      },
      author,
    );
    await stamp(id, when);
    return id;
  };

  const change = async (id: string, values: Change, author: ChangeAuthor = gerente(), when = A_MINUTE_AGO) => {
    await withTenant(
      salon.id,
      (tx) =>
        tx
          .update(schema.appointments)
          .set({ ...values, ...(values.startsAt && { endsAt: endOf(values.startsAt) }) })
          .where(eq(schema.appointments.id, id)),
      author,
    );
    await stamp(id, when);
  };

  /** Horário cujo aviso já foi tratado: só o que vier depois conta. */
  const settled = async (pro: string, opts: Parameters<typeof book>[1] = {}) => {
    const id = await book(pro, opts);
    await admin`update appointment_events set notified_at = now() where appointment_id = ${id}`;
    return id;
  };

  const pending = async (id: string) =>
    (await admin`select count(*)::int as n from appointment_events where appointment_id = ${id} and notified_at is null`)[0]!
      .n as number;

  const tagOf = async (...ids: string[]) =>
    `agenda-mudou-${(await admin`select max(id)::int as id from appointment_events where appointment_id in ${admin(ids)}`)[0]!.id}`;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    schema = await import("@/db/schema");
    ({ runAgendaChangePush: run } = await import("@/features/appointment-history/push-run"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`truncate tenants cascade`;
    salon = await newSalon("Salão Push", ["Ana", "Bia", "Duda", "Semlogin", "Rita"]);
    other = await newSalon("Outro Push", ["Eva"]);
    await join(salon, "Dona", "owner", salon.pros.Duda!);
    await join(salon, "Gerente", "admin", null);
    await join(salon, "Recep", "reception", salon.pros.Rita!);
    await join(salon, "Ana", "professional", salon.pros.Ana!);
    await join(salon, "Bia", "professional", salon.pros.Bia!);
    await join(other, "Eva", "professional", other.pros.Eva!);
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${salon.id}, ${other.id})`;
    await admin`delete from "user" where id in ${admin(users)}`;
    await admin.end();
  });
  beforeEach(async () => {
    await admin`delete from appointments where tenant_id in (${salon.id}, ${other.id})`;
    await admin`delete from push_subscriptions where endpoint = 'https://push.test/morto'`;
    await admin`update professionals set active = true where tenant_id = ${salon.id}`;
    sent = [];
    broken = new Set();
    h.downTenant = "";
    h.lookups = [];
  });

  it("gerente marca para a Ana: só a Ana recebe, uma vez, mesmo rodando duas vezes", async () => {
    const id = await book("Ana");
    expect(await run(port, NOW)).toEqual({ sent: 1, removed: 0, failed: 0 });
    await run(port, NOW);
    expect(sent).toEqual([
      {
        to: "ana",
        title: "Novo horário: Clara",
        body: "qui 16/05 · 14h. Por Gerente.",
        url: "/agenda?d=2030-05-16",
        tag: await tagOf(id),
      },
    ]);
  });

  it("duas mudanças em rodadas diferentes têm tags diferentes: a segunda não troca a primeira em silêncio", async () => {
    const id = await book("Ana");
    await run(port, NOW);
    await change(id, { startsAt: hoursAfter(SLOT, 2) });
    await run(port, NOW);
    expect(sent).toHaveLength(2);
    expect(sent[0]!.tag).not.toBe(sent[1]!.tag);
    expect(sent[1]!.tag).toBe(await tagOf(id));
  });

  it("agendamento da IA às 23h: para amanhã 14h toca às 6h; para amanhã 8h toca na hora", async () => {
    const night = at("2030-05-14T23:00");
    const when = new Date(night.getTime() - 60_000);
    const late = await book("Duda", { author: AI, startsAt: at("2030-05-15T14:00"), when });
    await run(port, night);
    expect(sent).toEqual([]);
    expect(await pending(late)).toBe(1);
    await run(port, at("2030-05-15T06:00"));
    expect(textOf("dona")).toEqual(["Novo horário: Clara | qua 15/05 · 14h. Pela IA."]);
    sent = [];
    await book("Duda", { author: AI, startsAt: at("2030-05-15T08:00"), when });
    await run(port, night);
    expect(who()).toEqual(["dona"]);
  });

  it("pedido da IA que espera o ok abre Pendências; reserva esperando o sinal só avisa depois de paga", async () => {
    await book("Duda", { author: AI, extra: { awaitingOwner: true, status: "pending_confirmation" } });
    await run(port, NOW);
    expect(sent).toMatchObject([{ to: "dona", title: "Clara quer um horário", url: "/pendencias" }]);
    sent = [];
    const held = await book("Duda", { author: AI, startsAt: hoursAfter(SLOT, 2) });
    await admin`update appointments set public_hold_until = ${hoursAfter(NOW, 1)} where id = ${held}`;
    await run(port, NOW);
    expect(sent).toEqual([]);
    await admin`update appointments set public_hold_until = null where id = ${held}`;
    await run(port, NOW);
    expect(who()).toEqual(["dona"]);
  });

  it("profissional desativada não recebe o que passaram ou cancelaram dela; quem recebeu o horário, sim", async () => {
    const passed = await settled("Ana");
    const cancelled = await settled("Ana", { startsAt: hoursAfter(SLOT, 2) });
    await admin`update professionals set active = false where id = ${salon.pros.Ana!}`;
    await change(passed, { professionalId: salon.pros.Bia });
    await change(cancelled, { status: "cancelled" });
    await run(port, NOW);
    expect(who()).toEqual(["bia"]);
    expect([await pending(passed), await pending(cancelled)]).toEqual([0, 0]);
  });

  it("a Ana marca para ela mesma: ninguém recebe", async () => {
    const id = await book("Ana", { author: staff("Ana") });
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(0);
  });

  it("a Ana marca e a gerente cancela antes da rodada: a Ana lê que foi cancelado", async () => {
    const id = await book("Ana", { author: staff("Ana") });
    await change(id, { status: "cancelled" });
    await run(port, NOW);
    expect(who()).toEqual(["ana"]);
    expect(textOf("ana")).toEqual(["Horário de Clara foi cancelado | qui 16/05 · 14h. Por Gerente."]);
  });

  it("mudança com menos de 20 s espera a próxima rodada", async () => {
    const id = await book("Ana", { when: new Date(NOW.getTime() - 19_000) });
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(1);
    await run(port, new Date(NOW.getTime() + 60_000));
    expect(who()).toEqual(["ana"]);
  });

  it("a mexida mais nova com menos de 20 s segura o horário inteiro", async () => {
    const id = await book("Ana");
    await change(id, { startsAt: hoursAfter(SLOT, 2) }, gerente(), new Date(NOW.getTime() - 5_000));
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(2);
  });

  it("arrastar e desfazer: ninguém recebe e a linha fica resolvida", async () => {
    const id = await settled("Ana");
    await change(id, { startsAt: hoursAfter(SLOT, 2) });
    await change(id, { startsAt: SLOT });
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(0);
  });

  it("cancelar e desfazer: ninguém recebe", async () => {
    const id = await settled("Ana");
    await change(id, { status: "cancelled" });
    await change(id, { status: "confirmed" });
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(0);
  });

  it("passou da Ana para a Bia: a Ana lê que saiu, a Bia lê que entrou", async () => {
    const id = await settled("Ana");
    await change(id, { professionalId: salon.pros.Bia });
    await run(port, NOW);
    expect(who()).toEqual(["ana", "bia"]);
    expect(textOf("ana")).toEqual(["Horário de Clara saiu da sua agenda | qui 16/05 · 14h passou para Bia. Por Gerente."]);
    expect(textOf("bia")).toEqual(["Novo horário: Clara | qui 16/05 · 14h. Por Gerente."]);
  });

  it("horário marcado pelo link ontem e movido hoje pela gerente: a Ana lê 'mudou', não 'novo'", async () => {
    const id = await book("Ana", { author: CLIENT_LINK, when: hoursAfter(NOW, -20) });
    await change(id, { startsAt: hoursAfter(SLOT, 2) });
    await run(port, NOW);
    expect(textOf("ana")).toEqual(["Horário de Clara mudou | De qui 16/05 · 14h para qui 16/05 · 16h. Por Gerente."]);
    // A linha do link também fica resolvida
    expect(await pending(id)).toBe(0);
  });

  it("4 horários de uma vez: um aviso '4 mudanças na sua agenda'", async () => {
    const ids: string[] = [];
    for (let week = 0; week < 4; week++) ids.push(await book("Ana", { startsAt: hoursAfter(SLOT, week * 168) }));
    expect(await run(port, NOW)).toEqual({ sent: 1, removed: 0, failed: 0 });
    expect(sent).toEqual([
      { to: "ana", title: "4 mudanças na sua agenda", body: "Toque para ver no sino.", url: "/agenda", tag: await tagOf(...ids) },
    ]);
  });

  it("23h para 15h de amanhã: espera; às 6h sai; cancelado às 23h30 antes de sair: nada toca", async () => {
    const written = at("2030-05-14T22:59");
    const startsAt = at("2030-05-15T15:00");
    const kept = await book("Ana", { startsAt, when: written });
    const undone = await book("Bia", { startsAt, when: written });
    await run(port, at("2030-05-14T23:00"));
    expect(sent).toEqual([]);
    expect(await pending(kept)).toBe(1);

    await change(undone, { status: "cancelled" }, gerente(), at("2030-05-14T23:30"));
    await run(port, at("2030-05-15T06:00"));
    expect(who()).toEqual(["ana"]);
    expect(await pending(undone)).toBe(0);
  });

  it("23h para as 8h de amanhã: toca na hora", async () => {
    await book("Ana", { startsAt: at("2030-05-15T08:00"), when: at("2030-05-14T22:59") });
    await run(port, at("2030-05-14T23:00"));
    expect(who()).toEqual(["ana"]);
  });

  it("de madrugada, o horário de onde saiu já passou e não conta como cedo", async () => {
    const id = await settled("Ana", { startsAt: at("2030-05-14T16:00") });
    await change(id, { startsAt: at("2030-05-20T15:00") }, gerente(), at("2030-05-14T22:59"));
    await run(port, at("2030-05-14T23:00"));
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(1);
  });

  it("horário que já passou, ou mudança com mais de 24 h: resolve sem tocar", async () => {
    const past = await book("Ana", { startsAt: at("2030-05-14T09:00") });
    const stale = await book("Bia", { when: hoursAfter(NOW, -25) });
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect([await pending(past), await pending(stale)]).toEqual([0, 0]);
  });

  it("a cliente mudou por último pelo WhatsApp: resolve sem tocar, o caminho dela já avisou", async () => {
    const id = await book("Ana");
    await change(id, { status: "cancelled" }, CLIENT_WHATSAPP);
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(0);
  });

  it("a cliente remarcou por último pelo link: resolve sem tocar, o link já avisou", async () => {
    const id = await book("Ana");
    await change(id, { startsAt: hoursAfter(SLOT, 2) }, CLIENT_LINK);
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(0);
  });

  it("confirmar ou aprovar pelo app: resolve sem tocar e o salão não volta na rodada seguinte", async () => {
    const confirmed = await settled("Ana", { extra: { status: "pending_confirmation" } });
    const approved = await settled("Bia", { extra: { status: "pending_confirmation", awaitingOwner: true } });
    await change(confirmed, { status: "confirmed" });
    await change(approved, { status: "confirmed", awaitingOwner: false });
    await run(port, NOW);
    expect(h.lookups).toEqual([salon.id]);
    await run(port, NOW);
    expect(h.lookups).toEqual([salon.id]);
    expect(sent).toEqual([]);
    expect([await pending(confirmed), await pending(approved)]).toEqual([0, 0]);
  });

  it("profissional sem login: ninguém recebe; dona que atende recebe a dela", async () => {
    const nobody = await book("Semlogin");
    await book("Duda", { startsAt: hoursAfter(SLOT, 2) });
    await run(port, NOW);
    expect(who()).toEqual(["dona"]);
    expect(await pending(nobody)).toBe(0);
  });

  it("recepção ligada a uma agenda não recebe; o horário fica resolvido", async () => {
    const id = await book("Rita");
    await run(port, NOW);
    expect(sent).toEqual([]);
    expect(await pending(id)).toBe(0);
  });

  it("aparelho que falha não impede o do lado nem repete na rodada seguinte", async () => {
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${salon.id}, ${person("Ana")}, 'https://push.test/morto', 'p', 'a')`;
    await book("Ana");
    await book("Bia", { startsAt: hoursAfter(SLOT, 2) });
    broken.add("ana");
    expect(await run(port, NOW)).toEqual({ sent: 1, removed: 1, failed: 1 });
    expect(who()).toEqual(["bia"]);
    broken.clear();
    expect(await run(port, NOW)).toEqual({ sent: 0, removed: 0, failed: 0 });
  });

  it("erro num salão não para os outros", async () => {
    const stuck = await book("Ana");
    await book("Eva", { s: other });
    h.downTenant = salon.id;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await run(port, NOW)).toEqual({ sent: 1, removed: 0, failed: 1 });
    expect(String(log.mock.calls)).toContain("agenda_changes_tenant_failed");
    log.mockRestore();
    expect(who()).toEqual(["eva"]);
    // Sem a equipe, nada é marcado: a próxima rodada tenta de novo
    expect(await pending(stuck)).toBe(1);
  });
});
