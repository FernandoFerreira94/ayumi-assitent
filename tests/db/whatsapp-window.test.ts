// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("lastInboundAt (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, clientA: string, clientB: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let lastInboundAt: typeof import("@/features/messaging/window").lastInboundAt;
  let loadHandoff: typeof import("@/features/messaging/window").loadHandoff;
  const phone = "+5511933334444";
  const now = new Date("2026-12-09T12:00:00Z");
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000);

  async function add(client: string, tenant: string, direction: "in" | "out", at: Date, ext: string) {
    await admin`insert into messages (tenant_id, client_id, direction, kind, body, external_id, created_at)
      values (${tenant}, ${client}, ${direction}, 'client', 'oi', ${ext}, ${at})`;
  }

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ lastInboundAt, loadHandoff } = await import("@/features/messaging/window"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name, whatsapp_instance) values ('Salão A', 'win-a') returning id`;
    [{ id: B }] = await admin`insert into tenants (name, whatsapp_instance) values ('Salão B', 'win-b') returning id`;
    [{ id: clientA }] =
      await admin`insert into clients (tenant_id, name, phone_e164) values (${A}, 'Bia', ${phone}) returning id`;
    [{ id: clientB }] =
      await admin`insert into clients (tenant_id, name, phone_e164) values (${B}, 'Bia', ${phone}) returning id`;
  });
  afterAll(async () => admin.end());

  it("sem mensagens devolve null", async () => {
    expect(await withTenant(A, (tx) => lastInboundAt(tx, A, phone))).toBeNull();
  });

  it("mensagem enviada por nós não abre a janela", async () => {
    await add(clientA, A, "out", ago(1), "w-out-1");
    expect(await withTenant(A, (tx) => lastInboundAt(tx, A, phone))).toBeNull();
  });

  it("devolve a recebida mais recente da cliente com esse telefone", async () => {
    await add(clientA, A, "in", ago(30), "w-in-old");
    await add(clientA, A, "in", ago(2), "w-in-new");
    const at = await withTenant(A, (tx) => lastInboundAt(tx, A, phone));
    expect(at?.getTime()).toBe(ago(2).getTime());
  });

  it("recebida em outro salão (mesmo telefone) não conta", async () => {
    await add(clientB, B, "in", ago(0.5), "w-in-b");
    const at = await withTenant(A, (tx) => lastInboundAt(tx, A, phone));
    expect(at?.getTime()).toBe(ago(2).getTime());
    expect((await withTenant(B, (tx) => lastInboundAt(tx, B, phone)))?.getTime()).toBe(ago(0.5).getTime());
  });

  it("handoff: só no salão Meta, com telefone e janela fechada", async () => {
    const handoff = (at = now, client = clientA) => withTenant(A, (tx) => loadHandoff(tx, A, client, at));
    const later = (h: number) => new Date(ago(2).getTime() + h * 3_600_000);
    expect(await handoff(later(30))).toBeNull(); // QR code
    await admin`update tenants set whatsapp_provider = 'meta' where id = ${A}`;
    expect(await handoff(new Date(later(24).getTime() - 60_000))).toBeNull();
    expect(await handoff(later(24))).toEqual({ phoneDigits: "5511933334444", everWrote: true });
    const [{ id: quiet }] = await admin`insert into clients (tenant_id, name, phone_e164) values (${A}, 'Lu', '+5511955556666') returning id`;
    expect(await handoff(now, quiet)).toEqual({ phoneDigits: "5511955556666", everWrote: false });
    const [{ id: noPhone }] = await admin`insert into clients (tenant_id, name) values (${A}, 'Sem') returning id`;
    expect(await handoff(now, noPhone)).toBeNull();
  });
});
