// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { monthKey, shiftMonth } from "@/features/admin/month";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Sessão e rotas simuladas; o registro usa o Postgres de teste de verdade.
const state = vi.hoisted(() => ({
  session: null as null | { user: { id: string; twoFactorEnabled?: boolean }; session: { id: string } },
}));
vi.mock("@/lib/session", () => ({
  requireSession: async () => {
    if (!state.session) throw new Error("REDIRECT:/login");
    return state.session;
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }) }));
const ADMIN = "adm-guard-u";
const SID = "adm-guard-s";

d("painel do dono: guard (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let guard: typeof import("@/features/admin/guard");
  let actions: typeof import("@/features/admin/actions");

  beforeAll(async () => {
    assertTestDatabase();
    process.env.ADMIN_USER_IDS = ADMIN;
    db = postgres(url!, { max: 1, onnotice: () => {} });
    await db`delete from "user" where id = ${ADMIN}`;
    await db`insert into "user" (id, name, email, "twoFactorEnabled") values (${ADMIN}, 'Dono', 'dono@t.test', true)`;
    await db`insert into session (id, "expiresAt", token, "userId") values (${SID}, now() + interval '1 day', 'tok-g', ${ADMIN})`;
    guard = await import("@/features/admin/guard");
    actions = await import("@/features/admin/actions");
  });
  afterAll(async () => {
    await db`delete from "user" where id = ${ADMIN}`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db.end();
  });
  beforeEach(async () => {
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    state.session = { user: { id: ADMIN, twoFactorEnabled: true }, session: { id: SID } };
  });

  it("quem não está em ADMIN_USER_IDS recebe 404, mesmo com 2FA ligado", async () => {
    state.session = { user: { id: "outra", twoFactorEnabled: true }, session: { id: SID } };
    await expect(guard.requireAdmin()).rejects.toThrow("NOT_FOUND");
    await expect(actions.endOtherSessions()).rejects.toThrow("NOT_FOUND");
  });

  it("sem login vai para o login", async () => {
    state.session = null;
    await expect(guard.requireAdmin()).rejects.toThrow("REDIRECT:/login");
  });

  it.each([true, false])("admin logado entra direto (2FA ligado: %s)", async (twoFactorEnabled) => {
    state.session = { user: { id: ADMIN, twoFactorEnabled }, session: { id: SID } };
    await expect(guard.requireAdmin()).resolves.toEqual({ userId: ADMIN, sessionId: SID });
  });

  it("ADMIN_USER_IDS vazio não libera ninguém", async () => {
    vi.stubEnv("ADMIN_USER_IDS", "");
    await expect(guard.requireAdmin()).rejects.toThrow("NOT_FOUND");
    vi.unstubAllEnvs();
  });

  it("desconectar outros aparelhos apaga as outras sessões e mantém a atual", async () => {
    await db`insert into session (id, "expiresAt", token, "userId") values
      ('adm-other-1', now() + interval '1 day', 'tok-o1', ${ADMIN}), ('adm-other-2', now() + interval '1 day', 'tok-o2', ${ADMIN})`;
    expect(await actions.endOtherSessions()).toEqual({ ok: true, data: { ended: 2 } });
    expect((await db`select id from session where "userId" = ${ADMIN}`).map((r) => r.id)).toEqual([SID]);
    expect(await db`select target from admin_audit_log where action = 'sessions_revoked'`).toEqual([{ target: "2" }]);
  });

  it("abrir a mesma tela de novo em 2 min não repete a linha do registro", async () => {
    const { logAdminAccess } = await import("@/features/admin/audit");
    await logAdminAccess({ userId: ADMIN, action: "view_overview" });
    await logAdminAccess({ userId: ADMIN, action: "view_overview" });
    await logAdminAccess({ userId: ADMIN, action: "view_subscriber", target: "a" });
    await logAdminAccess({ userId: ADMIN, action: "view_subscriber", target: "b" });
    await logAdminAccess({ userId: ADMIN, action: "export_payments", target: "2026-10" });
    await logAdminAccess({ userId: ADMIN, action: "export_payments", target: "2026-10" });
    const rows = await db`select action from admin_audit_log where user_id = ${ADMIN} order by id`;
    expect(rows.map((r) => r.action)).toEqual(["view_overview", "view_subscriber", "view_subscriber", "export_payments", "export_payments"]);
  });

  it("uso: conta agendamentos, mensagens e clientes de cada salão, como dono do banco", async () => {
    const [{ id: T }] = await db`insert into tenants (name, owner_name, whatsapp_instance) values ('Uso A', 'Ana', 'inst-uso-a') returning id`;
    const [{ id: S }] = await db`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    const [{ id: C }] = await db`insert into clients (tenant_id,name,phone_e164) values (${T},'X','+5511900000099') returning id`;
    await db`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status) values
      (${T},${C},${S},now() - interval '2 days',now() - interval '2 days' + interval '1 hour',10000,'done'),
      (${T},${C},${S},now() - interval '3 days',now() - interval '3 days' + interval '1 hour',10000,'cancelled'),
      (${T},${C},${S},now() - interval '40 days',now() - interval '40 days' + interval '1 hour',10000,'done'),
      (${T},${C},${S},now() + interval '40 days',now() + interval '40 days' + interval '1 hour',10000,'confirmed')`;
    // Criado no mês passado (fuso de São Paulo) para hoje: fora da conta do mês.
    await db`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,created_at) values
      (${T},${C},${S},now(),now() + interval '1 hour',10000,'confirmed',
       (date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') - interval '1 day')`;
    await db`insert into messages (tenant_id,client_id,direction,kind,body) values
      (${T},${C},'out','reminder','a'),(${T},${C},'out','reminder','b'),(${T},${C},'in','client','c'),
      (${T},${C},'out','phone','p')`;
    await db`insert into messages (tenant_id,client_id,direction,kind,body,delivery) values (${T},${C},'out','reminder','f','failed')`;
    await db`insert into memberships (user_id, tenant_id) values (${ADMIN}, ${T})`;
    try {
      const { getUsage } = await import("@/features/admin/usage");
      const r = (await getUsage(monthKey(new Date()))).find((u) => u.tenantId === T)!;
      expect(r).toMatchObject({ salonName: "Uso A", ownerName: "Ana", whatsapp: true, clients: 1 });
      // Criados no mês, sem cancelado: done de 2 dias, done de 40 dias e o futuro (todos criados agora) + o de hoje criado no mês passado.
      expect(r.apptsCreatedMonth).toBe(3);
      // Pela data marcada: o de hoje sempre cai no mês (os de -2 dias podem cair no mês passado no dia 1 ou 2).
      expect(r.apptsMonth).toBeGreaterThanOrEqual(1);
      expect(r).toMatchObject({ systemMsgsMonth: 2, phoneMsgsMonth: 1, failedMsgsMonth: 1, msgsInMonth: 1 });
      expect(r.lastSeenAt).toBeInstanceOf(Date);
      // Mês passado: as mensagens de agora ficam de fora (janela fechada no fim do mês).
      const past = (await getUsage(shiftMonth(monthKey(new Date()), -1))).find((u) => u.tenantId === T)!;
      expect(past).toMatchObject({ systemMsgsMonth: 0, phoneMsgsMonth: 0, failedMsgsMonth: 0, msgsInMonth: 0 });
    } finally {
      await db`delete from tenants where id = ${T}`;
    }
  });
});
