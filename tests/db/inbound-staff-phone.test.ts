// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("mensagem do número da equipe no WhatsApp (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;
  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  const sfx = Date.now();
  const deps = { portFor: async () => ({ sendText: async () => ({ id: `s-${sfx}` }), sendNotice: async () => ({ id: `n-${sfx}` }) }), push: null };
  const send = (id: string, phoneDigits: string) =>
    handleInbound({ tenantId: T, externalId: `${id}-${sfx}`, fromMe: false, phoneDigits, text: "1" }, deps);
  const count = async () => {
    const [c] = await admin`select count(*)::int as n from clients where tenant_id = ${T}`;
    const [m] = await admin`select count(*)::int as n from messages where tenant_id = ${T}`;
    return [c!.n, m!.n];
  };

  beforeAll(async () => {
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance)
      values (${"Salão Staff " + sfx}, ${"staff-" + sfx}) returning id`;
    await admin`insert into professionals (tenant_id, display_name, phone_e164) values (${T}, 'Bia', '+5512981110001')`;
    await admin`insert into professionals (tenant_id, display_name, phone_e164, active)
      values (${T}, 'Lu', '+5512981110002', false)`;
    for (const phone of ["+5512981110001", "+5512981110002"])
      await admin`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Cliente', ${phone})`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("profissional ativo: nada é gravado nem respondido (mesmo sem o nono dígito)", async () => {
    expect(await send("a", "551281110001")).toEqual({ handled: false, reason: "staff" });
    expect(await count()).toEqual([2, 0]);
  });

  it("profissional inativo segue o fluxo normal de cliente", async () => {
    expect(await send("b", "5512981110002")).toMatchObject({ handled: true });
    expect((await count())[1]).toBeGreaterThan(0);
  });
});
