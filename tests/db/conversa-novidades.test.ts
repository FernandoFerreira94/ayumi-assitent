// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const eu = vi.hoisted(() => ({ me: {} as Record<string, unknown>, on: true }));
vi.mock("@/lib/tenant", () => ({ requireTenant: async () => eu.me, isTenantReadOnly: async () => false }));
vi.mock("@/features/duet/flag", () => ({ duetEnabled: () => eu.on }));
vi.mock("@/features/shell/status", () => ({ whatsappState: async () => "open" }));

d("novidades da conversa (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, O: string, lia: string, rui: string;
  let carregar: typeof import("@/features/conversa/novidades").carregarNovidades;
  const h = (n: number) => new Date(Math.floor(Date.now() / 1000) * 1000 + n * 3_600_000);
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    ({ carregarNovidades: carregar } = await import("@/features/conversa/novidades"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values ('Novidades') returning id`;
    [{ id: O }] = await admin`insert into tenants (name) values ('Novidades B') returning id`;
    [{ id: lia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Lia',0) returning id`;
    [{ id: rui }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Rui',1) returning id`;
    const marca = async (t: string, pro: string | null, nome: string, ini: number, status: string, x: Record<string, unknown> = {}) => {
      const [s] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${t},${`Corte ${nome}`},60,5000) returning id`;
      const [c] = await admin`insert into clients (tenant_id,name) values (${t},${nome}) returning id`;
      const [a] = await admin`insert into appointments ${admin({ tenant_id: t, client_id: c!.id, service_id: s!.id, professional_id: pro, starts_at: h(ini), ends_at: h(ini + 1), blocked_until: h(ini + 1), price_cents: 5000, status, ...x } as never)} returning id`;
      ids[nome] = a!.id as string;
      ids[`c:${nome}`] = c!.id as string;
    };
    await marca(T, lia, "Ana", 5, "pending_confirmation", { reminder_sent_at: h(-20), no_reply_at: h(-2) });
    await marca(T, rui, "Bia", -5, "reschedule_requested");
    await marca(T, lia, "Caio", 30, "confirmed");
    await admin`insert into messages (tenant_id,client_id,appointment_id,direction,kind,body,intent,created_at) values (${T},${ids["c:Caio"]!},${ids.Caio!},'in','client','Vou sim','confirm',${h(-1)})`;
    const [fora] = await admin`insert into professionals (tenant_id, display_name, position) values (${O},'Fora',0) returning id`;
    await marca(O, fora!.id as string, "Zuleide", -5, "reschedule_requested");
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${O})`;
    await admin.end();
  });
  const de = async (role: string, professionalId: string | null = null) => {
    eu.me = { tenantId: T, userId: "u-nov", role, professionalId };
    const r = await carregar();
    if (!r.ok) throw new Error(r.code);
    return r.data;
  };

  it("da mais antiga para a mais nova, com a hora de cada fonte", async () => {
    const r = await de("owner");
    expect(r.dono).toBe(`${T}:u-nov`);
    expect(r.itens.map((i) => [i.aviso.id, i.em])).toEqual([
      [`close-${ids.Bia}`, h(-4).toISOString()],
      [`noreply-${ids.Ana}`, h(-2).toISOString()],
      [`message-${ids["c:Caio"]}`, h(-1).toISOString()],
    ]);
  });
  it("profissional recebe só as dela; ninguém vê outra conta", async () => {
    expect((await de("professional", rui)).itens.map((i) => i.aviso.id)).toEqual([`close-${ids.Bia}`]);
    expect(JSON.stringify(await de("owner"))).not.toContain("Zuleide");
  });
  it("gerente e recepção recebem sem dinheiro no texto", async () => {
    for (const p of ["admin", "reception"]) {
      const r = await de(p);
      expect(r.itens.length).toBeGreaterThan(0);
      expect(JSON.stringify(r)).not.toMatch(/R\$|priceCents/);
    }
  });
  it("lida no sino, some daqui", async () => {
    await admin`update messages set read_at = now() where tenant_id = ${T}`;
    expect((await de("owner")).itens.some((i) => i.aviso.id.startsWith("message-"))).toBe(false);
  });
  it("sem a chave, não responde", async () => {
    eu.on = false;
    expect(await carregar()).toEqual({ ok: false, code: "FORBIDDEN" });
    eu.on = true;
  });
});
