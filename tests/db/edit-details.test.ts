// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Editar agendamento: duração, valores e observação (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let editDetails: typeof import("@/features/appointments/core").editDetails;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ editDetails } = await import("@/features/appointments/core"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio E') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,6000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977770001') returning id`;
  });
  afterAll(async () => admin.end());

  const insert = async (start: string, status = "confirmed") => {
    const end = new Date(new Date(start).getTime() + 3600_000).toISOString();
    const [{ id }] = await admin`
      insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,reminder_sent_at,
        discount_kind,discount_value,discount_cents,extra_cents)
      values (${T},${cli},${svc},${start},${end},10100,${status},now(),'pct',15,900,5000) returning id`;
    return id as string;
  };
  const edit = (id: string, input: Partial<Parameters<typeof editDetails>[3]> = {}) =>
    withTenant(T, (tx) =>
      editDetails(tx, T, id, {
        durationMin: 60,
        discount: { kind: "pct", value: 15 },
        extra: { cents: 5000, label: null },
        notes: null,
        ...input,
      }),
    );

  it("muda valores e observação sem mexer em início, status nem lembrete", async () => {
    const id = await insert("2030-02-10T12:00:00Z");
    const res = await edit(id, { discount: { kind: "brl", value: 1000 }, extra: { cents: 2000, label: "Francesinha" }, notes: "Trouxe o esmalte" });
    expect(res).toEqual({ ok: true, data: { endsMoved: false, priceCents: 7000 } });
    const [row] = await admin`select price_cents, discount_kind, discount_value, discount_cents, extra_cents, extra_label,
      notes, status, reminder_sent_at, starts_at from appointments where id = ${id}`;
    expect(row).toMatchObject({
      price_cents: 7000,
      discount_kind: "brl",
      discount_value: 1000,
      discount_cents: 1000,
      extra_cents: 2000,
      extra_label: "Francesinha",
      notes: "Trouxe o esmalte",
      status: "confirmed",
    });
    expect(row.reminder_sent_at).not.toBeNull();
    expect(new Date(row.starts_at).toISOString()).toBe("2030-02-10T12:00:00.000Z");
  });

  it("duração muda só o término e recusa em cima do próximo atendimento", async () => {
    const id = await insert("2030-02-11T12:00:00Z");
    await insert("2030-02-11T14:00:00Z");
    expect(await edit(id, { durationMin: 90 })).toMatchObject({ ok: true, data: { endsMoved: true } });
    const [row] = await admin`select ends_at from appointments where id = ${id}`;
    expect(new Date(row.ends_at).toISOString()).toBe("2030-02-11T13:30:00.000Z");
    expect(await edit(id, { durationMin: 180 })).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  it("concluído só muda observação/duração; cancelado não edita", async () => {
    const done = await insert("2030-02-12T12:00:00Z", "done");
    expect(await edit(done, { extra: null })).toMatchObject({ ok: false, code: "PRICE_LOCKED_DONE" });
    expect(await edit(done, { notes: "ok" })).toMatchObject({ ok: true });
    const cancelled = await insert("2030-02-12T15:00:00Z", "cancelled");
    expect(await edit(cancelled, { notes: "x" })).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
  });

  it("pago trava o valor; sinal pedido que vira o total some", async () => {
    const paid = await insert("2030-02-13T12:00:00Z");
    await admin`update appointments set paid_at = now() where id = ${paid}`;
    expect(await edit(paid, { extra: null })).toMatchObject({ ok: false, code: "PRICE_LOCKED_PAID" });
    const asked = await insert("2030-02-13T15:00:00Z");
    await admin`update appointments set deposit_requested_cents = 3000 where id = ${asked}`;
    // 60 − 9 = 51; sem adicional e com 100% de desconto fica 0 ≤ 30: o pedido de sinal sai
    expect(await edit(asked, { discount: { kind: "pct", value: 100 }, extra: null })).toMatchObject({ ok: true });
    const [row] = await admin`select deposit_requested_cents, price_cents from appointments where id = ${asked}`;
    expect(row).toEqual({ deposit_requested_cents: null, price_cents: 0 });
  });
});
