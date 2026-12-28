// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const me = vi.hoisted(() => ({ tenantId: "", role: "owner" as "owner" | "professional" }));
vi.mock("@/lib/writable", () => ({
  writableOrReadOnly: async () => ({ ok: true, tenantId: me.tenantId, userId: "u-agia", role: me.role, professionalId: null }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

d("Agenda automática: gravar ajustes (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let actions: typeof import("@/features/agenda-ia/actions");

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    actions = await import("@/features/agenda-ia/actions");
  });
  afterAll(async () => {
    await db`delete from tenants`;
    await db.end();
  });
  beforeEach(async () => {
    await db`delete from tenants`;
    const [t] = await db`insert into tenants (name, addon_agenda_automatica) values ('Conta', true) returning id`;
    me.tenantId = t!.id as string;
    me.role = "owner";
    await db`insert into professionals (tenant_id, display_name) values (${me.tenantId}, 'Eu')`;
  });
  const enabled = async () => (await db`select enabled from ai_agent_config where tenant_id = ${me.tenantId}`)[0]?.enabled ?? false;

  it("não liga sem WhatsApp conectado", async () => {
    expect(await actions.saveAgentAction({ enabled: true })).toMatchObject({ ok: false, code: "WHATSAPP_OFFLINE" });
    expect(await enabled()).toBe(false);
  });

  it("liga com WhatsApp conectado e grava o recado", async () => {
    await db`update tenants set whatsapp_instance = ${"t-" + me.tenantId} where id = ${me.tenantId}`;
    expect((await actions.saveAgentAction({ enabled: true })).ok).toBe(true);
    expect((await actions.saveAgentAction({ rules: "Não atendo criança" })).ok).toBe(true);
    expect(await enabled()).toBe(true);
    expect((await db`select ai_rules from tenants where id = ${me.tenantId}`)[0]!.ai_rules).toBe("Não atendo criança");
  });

  it("profissional e conta sem o pacote não gravam", async () => {
    me.role = "professional";
    expect(await actions.saveAgentAction({ guestsOn: true })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    me.role = "owner";
    await db`update tenants set addon_agenda_automatica = false where id = ${me.tenantId}`;
    expect(await actions.saveAgentAction({ guestsOn: true })).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
  });
});
