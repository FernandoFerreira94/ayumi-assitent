// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const state = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/session", () => ({ requireSession: async () => ({ user: { id: state.userId }, session: { id: "s-agia" } }) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ADMIN = "adm-agia-u";
const NOW = new Date("2030-05-13T10:00:00-03:00");

d("Agenda automática: acesso, configuração e limites (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let A: string, B: string, convA: string;
  let access: typeof import("@/features/agenda-ia/access");
  let config: typeof import("@/features/agenda-ia/config");
  let usage: typeof import("@/features/agenda-ia/usage");
  let platform: typeof import("@/features/agenda-ia/platform");
  let admin: typeof import("@/features/admin/agenda-ia-actions");
  let client: typeof import("@/db/client");

  const tenant = async (name: string) => {
    const [t] = await db`insert into tenants (name) values (${name}) returning id`;
    await db`insert into professionals (tenant_id, display_name) values (${t!.id}, ${name})`;
    return t!.id as string;
  };
  const inA = <T>(fn: (tx: import("@/db/client").Tx) => Promise<T>) => client.withTenant(A, fn);

  beforeAll(async () => {
    assertTestDatabase();
    process.env.ADMIN_USER_IDS = ADMIN;
    db = postgres(url!, { max: 2, onnotice: () => {} });
    await db`delete from "user" where id = ${ADMIN}`;
    await db`insert into "user" (id, name, email) values (${ADMIN}, 'Dono', 'dono-agia@t.test')`;
    access = await import("@/features/agenda-ia/access");
    config = await import("@/features/agenda-ia/config");
    usage = await import("@/features/agenda-ia/usage");
    platform = await import("@/features/agenda-ia/platform");
    admin = await import("@/features/admin/agenda-ia-actions");
    client = await import("@/db/client");
  });
  afterAll(async () => {
    await db`delete from tenants`;
    await db`delete from platform_ai_agent`;
    await db`delete from "user" where id = ${ADMIN}`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db.end();
  });
  beforeEach(async () => {
    state.userId = ADMIN;
    await db`delete from tenants`;
    await db`delete from platform_ai_agent`;
    A = await tenant("Conta A");
    B = await tenant("Conta B");
    const [c] = await db`insert into ai_conversations (tenant_id, phone) values (${A}, '+5511911110000') returning id`;
    convA = c!.id as string;
  });

  const addon = (on: boolean, extra: { amount?: number; unit?: string } = {}) => admin.setAgentAddonAdminAction({ tenantId: A, on, ...extra });

  it("grava o jeito de falar sem mexer no resto; conta sem linha lê os padrões", async () => {
    expect(await inA((tx) => config.loadAgentConfig(tx, A))).toMatchObject({ tone: "acolhedora", emoji: "poucos", rulesOn: true });
    await inA((tx) => config.saveAgentConfig(tx, A, ADMIN, { guestsOn: true, levels: { book: "off" } }));
    await inA((tx) => config.saveAgentConfig(tx, A, ADMIN, { tone: "delicada" }));
    await inA((tx) => config.saveAgentConfig(tx, A, ADMIN, { rulesOn: false }));
    expect(await inA((tx) => config.loadAgentConfig(tx, A))).toMatchObject({ tone: "delicada", emoji: "poucos", rulesOn: false, guestsOn: true, levels: { book: "off" } });
    await expect(db`update ai_agent_config set tone = 'brava' where tenant_id = ${A}`).rejects.toThrow();
  });

  it("conta nova fica bloqueada; o admin libera e desliga", async () => {
    expect(await access.agentAccess(A)).toBe("locked");
    expect((await addon(true)).ok).toBe(true);
    expect(await access.agentAccess(A)).toBe("ready");
    expect(await access.agentAccess(B)).toBe("locked");
    expect((await addon(false)).ok).toBe(true);
    expect(await access.agentAccess(A)).toBe("locked");
  });

  it("prazo vencido conta como sem o pacote", async () => {
    expect((await addon(true, { amount: 2, unit: "days" })).ok).toBe(true);
    expect(await access.agentAccess(A)).toBe("ready");
    expect(await access.agentAccess(A, new Date(Date.now() + 3 * 86_400_000))).toBe("locked");
  });

  it("Empresa e conta só para consulta não têm acesso", async () => {
    await addon(true);
    await db`update tenants set plan = 'empresa' where id = ${A}`;
    expect(await access.agentAccess(A)).toBe("none");
    await db`update tenants set plan = 'individual', read_only_since = now() where id = ${A}`;
    expect(await access.agentAccess(A)).toBe("none");
  });

  it("quem não é admin não libera nada", async () => {
    state.userId = "outra-pessoa";
    await expect(addon(true)).rejects.toThrow("NOT_FOUND");
    expect(await access.agentAccess(A)).toBe("locked");
  });

  it("só roda com chave geral, pacote e interruptor da dona", async () => {
    expect(await access.agentRuns(A)).toBe(false);
    await addon(true);
    await inA((tx) => config.saveAgentConfig(tx, A, "u1", { enabled: true }));
    expect(await access.agentRuns(A)).toBe(false);
    await platform.setPlatformAgent(true, ADMIN);
    expect(await access.agentRuns(A)).toBe(true);
    await addon(false);
    expect(await access.agentRuns(A)).toBe(false);
  });

  it("Espera meu ok faz Agendar nascer em Pede ok, e a escolha depois não muda sozinha", async () => {
    await db`update tenants set public_needs_ok = true where id = ${A}`;
    expect((await inA((tx) => config.loadAgentConfig(tx, A))).levels).toEqual({ book: "ask", reschedule: "auto", cancel: "ask" });
    await inA((tx) => config.saveAgentConfig(tx, A, "u1", { levels: { book: "auto" } }));
    await inA((tx) => config.saveAgentConfig(tx, A, "u1", { enabled: true }));
    const saved = await inA((tx) => config.loadAgentConfig(tx, A));
    expect(saved.levels.book).toBe("auto");
    expect(saved.enabled).toBe(true);
  });

  it("conta a 150ª conversa e barra a 151ª; a mesma janela não conta duas vezes", async () => {
    await db`insert into ai_usage (tenant_id, month, conversations) values (${A}, '2030-05-01', 149)`;
    const both = await Promise.all([1, 2].map(() => inA((tx) => usage.openWindow(tx, A, convA, NOW))));
    expect(both).toEqual(["ok", "ok"]);
    expect(await inA((tx) => usage.conversationsUsed(tx, A, NOW))).toBe(150);
    const [other] = await db`insert into ai_conversations (tenant_id, phone) values (${A}, '+5511922220000') returning id`;
    expect(await inA((tx) => usage.openWindow(tx, A, other!.id as string, NOW))).toBe("capped");
  });

  it("para no teto de gasto do dia", async () => {
    expect(await usage.overBudget(A, NOW)).toBe(false);
    await db`insert into ai_runs (tenant_id, output, cost_micros, model, prompt_version, created_at)
      values (${A}, 'reply', 300000, 'm', 'v', ${NOW.toISOString()})`;
    expect(await usage.overBudget(A, NOW)).toBe(true);
    expect(await usage.overBudget(B, NOW)).toBe(false);
  });

  it("uma conta não lê a outra e o app não mexe na chave geral", async () => {
    await inA((tx) => config.saveAgentConfig(tx, A, "u1", { enabled: true }));
    await db`insert into ai_usage (tenant_id, month, conversations) values (${A}, '2030-05-01', 1)`;
    await client.withTenant(B, async (tx) => {
      for (const table of ["ai_agent_config", "ai_agent_levels", "ai_conversations", "ai_usage", "ai_runs", "ai_guest_messages"]) {
        const { sql } = await import("drizzle-orm");
        expect(Array.from(await tx.execute(sql.raw(`select 1 from ${table}`)))).toHaveLength(0);
      }
    });
    const { sql } = await import("drizzle-orm");
    await expect(inA((tx) => tx.execute(sql`select enabled from platform_ai_agent`))).rejects.toThrow();
    await expect(inA((tx) => tx.execute(sql`update tenants set addon_agenda_automatica = true`))).rejects.toThrow();
  });
});
