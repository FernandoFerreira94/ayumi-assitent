// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("frases do mês (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let months: typeof import("@/features/owner-notices/months");
  let job: typeof import("@/features/owner-notices/month-run");

  const month = "2027-01";
  const usage = { inputTokens: 100, outputTokens: 200, costMicros: 110 };
  const phrases = { banks: { opener: ["Que o dia seja leve."] }, greetings: {} };
  const generate = vi.fn(async () => ({ phrases, usage }));
  const notify = vi.fn(async () => ({ ntfy: true, pushed: true }));
  const run = (today: string) => job.runNoticeMonth({ today, generate, notify });
  const row = async () => (await db`select * from platform_notice_months where month = '2027-01-01'`)[0]!;
  const approve = () => db`update platform_notice_months set status = 'approved', approved_at = now(), approved_by = 't'`;

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    months = await import("@/features/owner-notices/months");
    job = await import("@/features/owner-notices/month-run");
  });
  beforeEach(async () => {
    await db`delete from platform_notice_months`;
    generate.mockClear();
    notify.mockClear();
  });
  afterAll(async () => {
    await db`delete from platform_notice_months`;
    await db.end();
  });

  it("dois ao mesmo tempo: um só leva a geração", async () => {
    const got = await Promise.all([months.claimMonth(month), months.claimMonth(month)]);
    expect(got.sort()).toEqual([false, true]);
  });

  it("gerando há mais de 15 minutos pode ser retomado", async () => {
    await months.claimMonth(month);
    expect(await months.claimMonth(month)).toBe(false);
    await db`update platform_notice_months set claimed_at = now() - interval '16 minutes'`;
    expect(await months.claimMonth(month)).toBe(true);
  });

  it("a que falhou só volta no dia seguinte", async () => {
    await months.claimMonth(month);
    await months.failMonth(month, usage);
    expect(await row()).toMatchObject({ status: "failed", cost_micros: 110 });
    expect(await months.claimMonth(month)).toBe(false);
    await db`update platform_notice_months set claimed_at = now() - interval '1 day'`;
    expect(await months.claimMonth(month)).toBe(true);
  });

  it("a quarta geração é negada", async () => {
    for (let i = 0; i < 3; i++) {
      expect(await months.claimMonth(month)).toBe(true);
      await months.saveDraft(month, phrases, usage);
    }
    expect(await months.claimMonth(month)).toBe(false);
    expect(await row()).toMatchObject({ generations: 3, cost_micros: 330 });
  });

  it("app_user não lê a tabela", async () => {
    await expect(
      db.begin(async (tx) => {
        await tx`set local role app_user`;
        return tx`select 1 from platform_notice_months`;
      }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("só vale para sorteio o mês com aprovação, mesmo gerando de novo ou depois de uma falha", async () => {
    await months.claimMonth(month);
    await months.saveDraft(month, phrases, usage);
    expect(await months.approvedPhrases([month])).toEqual(new Map());
    await approve();
    await months.claimMonth(month);
    expect((await months.approvedPhrases([month, "2027-02"])).get(month)).toEqual(phrases);
    await months.failMonth(month);
    expect(await months.getMonth(month)).toMatchObject({ month, status: "approved", phrases, generations: 2 });
  });

  it("gerar de novo tira a aprovação; falha sem aprovação volta a rascunho", async () => {
    await months.claimMonth(month);
    await months.saveDraft(month, phrases, usage);
    await approve();
    await months.claimMonth(month);
    await months.saveDraft(month, phrases, usage);
    expect(await months.getMonth(month)).toMatchObject({ status: "draft", approvedAt: null });
    await months.claimMonth(month);
    await months.failMonth(month);
    expect((await months.getMonth(month))?.status).toBe("draft");
  });

  it("gera uma vez, avisa, e lembra uma vez só a 2 dias de o mês virar", async () => {
    expect(await run("2026-12-20")).toBe("generated");
    expect(await run("2026-12-29")).toBe("idle");
    expect(await run("2026-12-30")).toBe("reminded");
    expect(await run("2026-12-31")).toBe("idle");
    expect(generate).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls).toEqual([
      [{ title: "Frases de janeiro prontas", body: "Toque para ler e aprovar.", url: "/admin/frases" }],
      [
        {
          title: "Falta aprovar as frases de janeiro",
          body: "Sem aprovação, o mês começa com as frases fixas.",
          url: "/admin/frases",
        },
      ],
    ]);
  });

  it("mês aprovado não é lembrado nem gerado de novo", async () => {
    await run("2026-12-20");
    await approve();
    expect(await run("2026-12-30")).toBe("idle");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("falha na geração fica gravada e não derruba o job", async () => {
    generate.mockRejectedValueOnce(new Error("timeout"));
    expect(await run("2026-12-20")).toBe("failed");
    expect((await row()).status).toBe("failed");
    expect(notify).not.toHaveBeenCalled();
  });
});
