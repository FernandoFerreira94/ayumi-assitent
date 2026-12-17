// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const state = vi.hoisted(() => ({ userId: "u-tour" }));
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user: { id: state.userId }, session: { id: "s" } }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("tour por página: o que já foi visto (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let act: typeof import("@/features/tour/actions");
  const seen = async () =>
    (await admin`select page_tours_seen from memberships where user_id = ${state.userId}`)[0]
      .page_tours_seen as string[];

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    act = await import("@/features/tour/actions");
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-%'`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    await admin`insert into "user" (id, name, email) values (${state.userId}, 'Dona', 'dona-tour@teste.local')`;
    await admin`insert into memberships (user_id, tenant_id, role) values (${state.userId}, ${T}, 'owner')`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-%'`;
    await admin.end();
  });

  it("começa vazio", async () => {
    expect(await seen()).toEqual([]);
  });

  it("finishPageTour duas vezes deixa uma entrada só", async () => {
    expect(await act.finishPageTour("clientes")).toEqual({ ok: true });
    expect(await act.finishPageTour("clientes")).toEqual({ ok: true });
    expect(await act.finishPageTour("financeiro")).toEqual({ ok: true });
    expect((await seen()).sort()).toEqual(["clientes", "financeiro"]);
  });

  it("id desconhecido devolve VALIDATION e não grava", async () => {
    expect(await act.finishPageTour("outra" as never)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await seen()).toEqual([]);
  });

  it("resetPageTours esvazia e não mexe no tour principal", async () => {
    await admin`update memberships set tour_done_at = now() where user_id = ${state.userId}`;
    await act.finishPageTour("recursos");
    expect(await act.resetPageTours()).toEqual({ ok: true });
    expect(await seen()).toEqual([]);
    const [m] = await admin`select tour_done_at from memberships where user_id = ${state.userId}`;
    expect(m.tour_done_at).not.toBeNull();
  });
});
