// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Sessão e rotas simuladas; guard, registro, cortesia e banco são de verdade. Mercado Pago e avisos são falsos.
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
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const gw = vi.hoisted(() => ({
  createPreapproval: vi.fn(),
  getPreapproval: vi.fn(),
  getAuthorizedPayment: vi.fn(),
  cancelPreapproval: vi.fn(),
  updatePreapprovalAmount: vi.fn(),
  pausePreapproval: vi.fn(),
  resumePreapproval: vi.fn(),
}));
vi.mock("@/features/billing/mercadopago-billing", () => ({ createMercadoPagoBilling: () => gw }));
const notifyOwner = vi.hoisted(() => vi.fn());
vi.mock("@/features/admin/courtesy-notify", () => ({ notifyCourtesyOwner: notifyOwner }));

const ADMIN = "adm-court-u";
const OTHER = "adm-court-other";
const SID = "adm-court-s";
const NEXT = "2027-01-07T12:00:00Z";

d("admin concede cortesia (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let actions: typeof import("@/features/admin/courtesy-actions");
  let queries: typeof import("@/features/admin/queries");
  let T: string;

  const grants = () => db`select * from billing_courtesy_grants where tenant_id = ${T} order by created_at`;
  const audit = () => db`select * from admin_audit_log where user_id = ${ADMIN} and action = 'courtesy_granted'`;
  const input = (o: Record<string, unknown> = {}) => ({ tenantId: T, days: 90, reason: "Parceira de lançamento", notify: false, ...o });

  beforeAll(async () => {
    assertTestDatabase();
    process.env.ADMIN_USER_IDS = ADMIN;
    process.env.BILLING_ENABLED = "true";
    db = postgres(url!, { max: 1, onnotice: () => {} });
    await db`delete from "user" where id in (${ADMIN}, ${OTHER})`;
    await db`insert into "user" (id, name, email, "twoFactorEnabled") values (${ADMIN}, 'Dono', 'dono@t.test', true), (${OTHER}, 'Outra', 'outra@t.test', true)`;
    await db`insert into session (id, "expiresAt", token, "userId") values (${SID}, now() + interval '1 day', 'tok-court', ${ADMIN})`;
    actions = await import("@/features/admin/courtesy-actions");
    queries = await import("@/features/admin/queries");
  });
  afterAll(async () => {
    await db`delete from tenants`;
    await db`delete from "user" where id in (${ADMIN}, ${OTHER})`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db.end();
  });
  beforeEach(async () => {
    Object.values(gw).forEach((f) => f.mockReset());
    notifyOwner.mockReset();
    process.env.BILLING_ENABLED = "true";
    await db`delete from tenants`;
    await db`delete from admin_step_up`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db`insert into admin_step_up (session_id, user_id) values (${SID}, ${ADMIN})`;
    [{ id: T }] = await db`insert into tenants (name) values ('Studio Exemplo') returning id`;
    await db`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, current_period_end, next_payment_at)
      values (${T}, 'individual', 'month', 'active', 3990, 'pre-live', ${NEXT}, ${NEXT})`;
    state.session = { user: { id: ADMIN, twoFactorEnabled: true }, session: { id: SID } };
  });

  it("quem não é admin é negado (404) e nada é gravado", async () => {
    state.session = { user: { id: OTHER, twoFactorEnabled: true }, session: { id: "x" } };
    await expect(actions.grantCourtesyAdminAction(input())).rejects.toThrow("NOT_FOUND");
    expect(await grants()).toHaveLength(0);
    expect(gw.pausePreapproval).not.toHaveBeenCalled();
  });

  it("sem step-up o painel manda verificar e nada é gravado", async () => {
    await db`delete from admin_step_up`;
    await expect(actions.grantCourtesyAdminAction(input())).rejects.toThrow("REDIRECT:/admin/verificar");
    expect(await grants()).toHaveLength(0);
  });

  it("concede 3 meses com motivo: linha admin com granted_by, registro no painel e cobrança pausada", async () => {
    const r = await actions.grantCourtesyAdminAction(input());
    expect(r).toEqual({ ok: true, data: { endsAt: "2027-04-07T12:00:00.000Z" } });
    const g = await grants();
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ source: "admin", days: 90, reason: "Parceira de lançamento", granted_by: ADMIN });
    expect((await audit())[0]).toMatchObject({ target: T });
    expect(gw.pausePreapproval).toHaveBeenCalledWith("pre-live");
    expect(notifyOwner).not.toHaveBeenCalled();
  });

  it("notify: true avisa o responsável depois de gravar; notify: false não", async () => {
    await actions.grantCourtesyAdminAction(input({ notify: true }));
    expect(notifyOwner).toHaveBeenCalledTimes(1);
    expect(notifyOwner).toHaveBeenCalledWith(T, new Date("2027-04-07T12:00:00Z"));
  });

  it("falha no aviso não desfaz a cortesia", async () => {
    notifyOwner.mockRejectedValueOnce(new Error("push fora"));
    const r = await actions.grantCourtesyAdminAction(input({ notify: true }));
    expect(r.ok).toBe(true);
    expect(await grants()).toHaveLength(1);
  });

  it("motivo obrigatório e dias só 14/30/60/90", async () => {
    expect(await actions.grantCourtesyAdminAction(input({ reason: "   " }))).toEqual({ ok: false, code: "VALIDATION", field: "reason" });
    expect(await actions.grantCourtesyAdminAction(input({ days: 45 }))).toEqual({ ok: false, code: "VALIDATION", field: "days" });
    expect(await actions.grantCourtesyAdminAction(input({ tenantId: "x" }))).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await grants()).toHaveLength(0);
  });

  it("estabelecimento inexistente: NOT_FOUND", async () => {
    const r = await actions.grantCourtesyAdminAction(input({ tenantId: "22222222-2222-4222-8222-222222222222" }));
    expect(r).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("sem assinatura vigente também vale (parte de agora, sem tocar no MP)", async () => {
    await db`delete from billing_subscriptions`;
    const r = await actions.grantCourtesyAdminAction(input({ days: 14 }));
    expect(r.ok).toBe(true);
    expect((await grants())[0]).toMatchObject({ subscription_id: null, source: "admin" });
    expect(gw.pausePreapproval).not.toHaveBeenCalled();
  });

  it("MP recusa a pausa: nada é gravado e a tela recebe indisponível", async () => {
    gw.pausePreapproval.mockRejectedValueOnce(new Error("mp 500"));
    const r = await actions.grantCourtesyAdminAction(input());
    expect(r).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(await grants()).toHaveLength(0);
    expect(await audit()).toHaveLength(0);
  });

  it("cobrança desligada: indisponível, sem gravar", async () => {
    process.env.BILLING_ENABLED = "false";
    expect(await actions.grantCourtesyAdminAction(input())).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(await grants()).toHaveLength(0);
  });

  it("histórico: oferta e cortesia do admin, a mais nova primeiro, com 'você' só para o admin atual", async () => {
    await db`insert into billing_courtesy_grants (tenant_id, days, source, reason, starts_at, ends_at, created_at)
      values (${T}, 14, 'cancel_offer', 'Aceitou a oferta ao cancelar', '2026-11-02T12:00:00Z', '2026-11-16T12:00:00Z', '2026-11-02T12:00:00Z')`;
    await db`insert into billing_courtesy_grants (tenant_id, days, source, reason, granted_by, starts_at, ends_at, created_at)
      values (${T}, 90, 'admin', 'Parceira de lançamento', ${ADMIN}, '2026-09-15T12:00:00Z', '2026-12-14T12:00:00Z', '2026-09-15T12:00:00Z')`;
    await db`insert into billing_courtesy_grants (tenant_id, days, source, reason, granted_by, starts_at, ends_at, created_at)
      values (${T}, 30, 'admin', 'Outro admin', ${OTHER}, '2026-10-01T12:00:00Z', '2026-10-31T12:00:00Z', '2026-10-01T12:00:00Z')`;
    const h = await queries.getCourtesyHistory(T);
    expect(h.map((x) => [x.source, x.days, x.reason, x.byYou])).toEqual([
      ["cancel_offer", 14, "Aceitou a oferta ao cancelar", false],
      ["admin", 30, "Outro admin", false],
      ["admin", 90, "Parceira de lançamento", true],
    ]);
  });

  it("histórico exige admin", async () => {
    state.session = { user: { id: OTHER, twoFactorEnabled: true }, session: { id: "x" } };
    await expect(queries.getCourtesyHistory(T)).rejects.toThrow("NOT_FOUND");
  });
});
