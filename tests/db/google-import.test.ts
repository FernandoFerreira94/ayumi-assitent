// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const H = 3_600_000;
const base = new Date(Date.now() + 3 * 86_400_000);
base.setUTCHours(12, 0, 0, 0);
const at = (h: number) => new Date(base.getTime() + h * H);
const from = new Date(Date.now() - 86_400_000);
const to = new Date(Date.now() + 30 * 86_400_000);

d("eventos do Google (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, P: string;
  let db: typeof import("@/db/client");
  let imp: typeof import("@/features/google/import");

  beforeAll(async () => {
    db = await import("@/db/client");
    imp = await import("@/features/google/import");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Studio A') returning id`;
    [{ id: P }] = await admin`insert into professionals (tenant_id, display_name) values (${A}, 'Ana') returning id`;
  });
  afterAll(async () => {
    await admin?.end();
  });

  const reader = (evs: { id: string; title: string; startsAt: Date; endsAt: Date }[]) => ({
    listEvents: async () => evs,
  });
  const rows = () =>
    admin`select google_event_id, reason from blocks where tenant_id=${A} and source='google' order by starts_at`;

  it("grava em lote, atualiza, apaga o que sumiu e aguenta id repetido", async () => {
    const many = Array.from({ length: 120 }, (_, i) => ({
      id: `g${i}`,
      title: `Evento ${i}`,
      startsAt: at(i),
      endsAt: at(i + 1),
    }));
    expect(await db.withTenant(A, (tx) => imp.importGoogleEvents(tx, A, P, reader(many), from, to))).toBe(120);
    expect(await rows()).toHaveLength(120);

    const next = [{ ...many[0], title: "Mudou" }, many[1], many[1]];
    await db.withTenant(A, (tx) => imp.importGoogleEvents(tx, A, P, reader(next), from, to));
    expect((await rows()).map((r) => [r.google_event_id, r.reason])).toEqual([
      ["g0", "Mudou"],
      ["g1", "Evento 1"],
    ]);
  });
});
