// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Sessão, rotas e IA simuladas; guard, registro, regras e banco são de verdade.
const state = vi.hoisted(() => ({ session: null as null | { user: { id: string }; session: { id: string } } }));
vi.mock("@/lib/session", () => ({ requireSession: async () => state.session }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const generate = vi.hoisted(() => vi.fn());
vi.mock("@/features/owner-notices/generate", async (orig) => ({
  ...(await orig<typeof import("@/features/owner-notices/generate")>()),
  generateMonth: generate,
}));

const ADMIN = "adm-frases-u";

d("Admin: frases do mês (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let actions: typeof import("@/features/owner-notices/month-actions");

  const month = "2027-01";
  const usage = { inputTokens: 100, outputTokens: 200, costMicros: 110 };
  const phrases = { banks: { opener: ["Que o dia seja leve.", "Vamos com tudo hoje!"] }, greetings: {} };
  const fresh = { banks: { opener: ["Frase nova."] }, greetings: {} };
  const row = async () => (await db`select * from platform_notice_months where month = '2027-01-01'`)[0]!;
  const audit = async () =>
    (await db`select action from admin_audit_log where user_id = ${ADMIN} order by created_at`).map((r) => r.action);
  const draft = () =>
    db`insert into platform_notice_months (month, status, phrases, generations)
      values ('2027-01-01', 'draft', ${JSON.stringify(phrases)}::text::jsonb, 1)`;
  const approve = () => actions.approveMonthAction({ month });
  const regenerate = () => actions.regenerateMonthAction({ month });
  const edit = (expected: string, text: string | null) =>
    actions.savePhraseAction({ month, group: "opener", index: 0, expected, text });

  beforeAll(async () => {
    assertTestDatabase();
    process.env.ADMIN_USER_IDS = ADMIN;
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-de-teste");
    // 21/12/2026: o mês a preparar é janeiro
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T12:00:00Z") });
    db = postgres(url!, { max: 1, onnotice: () => {} });
    await db`delete from "user" where id = ${ADMIN}`;
    await db`insert into "user" (id, name, email) values (${ADMIN}, 'Dono', 'dono-frases@t.test')`;
    actions = await import("@/features/owner-notices/month-actions");
  });
  beforeEach(async () => {
    await db`delete from platform_notice_months`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    state.session = { user: { id: ADMIN }, session: { id: "s" } };
    generate.mockReset();
    generate.mockResolvedValue({ phrases: fresh, usage });
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await db`delete from platform_notice_months`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db`delete from "user" where id = ${ADMIN}`;
    await db.end();
  });

  it("quem não é admin recebe 404 e nada muda", async () => {
    await draft();
    state.session = { user: { id: "outra" }, session: { id: "s" } };
    await expect(approve()).rejects.toThrow("NOT_FOUND");
    await expect(edit("Que o dia seja leve.", null)).rejects.toThrow("NOT_FOUND");
    await expect(regenerate()).rejects.toThrow("NOT_FOUND");
    expect(await row()).toMatchObject({ approved_at: null, generations: 1, phrases });
    expect(generate).not.toHaveBeenCalled();
  });

  it("aprovar grava quem aprovou e entra no registro", async () => {
    await draft();
    expect(await approve()).toEqual({ ok: true });
    expect(await row()).toMatchObject({ status: "approved", approved_by: ADMIN });
    expect((await row()).approved_at).not.toBeNull();
    expect(await audit()).toEqual(["month_phrases_approved"]);
  });

  it("mês sem frases não é aprovado", async () => {
    expect(await approve()).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("editar um mês aprovado troca a frase e mantém a aprovação", async () => {
    await draft();
    await approve();
    expect(await edit("Que o dia seja leve.", "Bom trabalho hoje!")).toEqual({ ok: true });
    expect((await row()).phrases.banks.opener).toEqual(["Bom trabalho hoje!", "Vamos com tudo hoje!"]);
    expect(await row()).toMatchObject({ status: "approved", approved_by: ADMIN });
  });

  it("editar com R$ devolve o motivo e não grava", async () => {
    await draft();
    expect(await edit("Que o dia seja leve.", "Ganhe R$ hoje")).toEqual({
      ok: false,
      code: "PHRASE_REJECTED",
      field: "Não pode falar de dinheiro.",
    });
    expect((await row()).phrases).toEqual(phrases);
    expect(await audit()).toEqual([]);
  });

  it("expected velho é conflito", async () => {
    await draft();
    expect(await edit("Texto antigo.", "Outra frase.")).toMatchObject({ ok: false, code: "PHRASE_STALE" });
    expect((await row()).phrases).toEqual(phrases);
  });

  it("gerar de novo volta a rascunho e a quarta geração é negada", async () => {
    await draft();
    await approve();
    expect(await regenerate()).toEqual({ ok: true });
    expect(await row()).toMatchObject({ status: "draft", approved_at: null, phrases: fresh, generations: 2 });
    expect(await regenerate()).toEqual({ ok: true });
    expect(await regenerate()).toMatchObject({ ok: false, code: "NOTICE_MONTH_LIMIT" });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("se a nova geração falhar, as frases e a aprovação ficam", async () => {
    await draft();
    await approve();
    generate.mockRejectedValueOnce(new Error("timeout"));
    expect(await regenerate()).toMatchObject({ ok: false, code: "NOTICE_GENERATE_FAILED" });
    expect(await row()).toMatchObject({ status: "approved", approved_by: ADMIN, phrases, generations: 2 });
  });

  it("gera o primeiro mês à mão a partir do dia 20 e pode tentar de novo no mesmo dia", async () => {
    generate.mockRejectedValueOnce(new Error("timeout"));
    expect(await regenerate()).toMatchObject({ ok: false, code: "NOTICE_GENERATE_FAILED" });
    expect((await row()).status).toBe("failed");
    expect(await regenerate()).toEqual({ ok: true });
    expect(await row()).toMatchObject({ status: "draft", generations: 2 });
  });

  it("sem a chave da IA, não reserva geração", async () => {
    await draft();
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await regenerate()).toMatchObject({ ok: false, code: "NOTICE_AI_OFF" });
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-de-teste");
    expect((await row()).generations).toBe(1);
    expect(generate).not.toHaveBeenCalled();
  });
});
