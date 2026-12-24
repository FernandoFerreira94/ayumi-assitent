// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

/** Simula o banco falhando só na leitura do mês aprovado. */
const readDown = vi.hoisted(() => ({ value: false }));
vi.mock("@/features/owner-notices/months", async (orig) => {
  const real = await orig<typeof import("@/features/owner-notices/months")>();
  return {
    ...real,
    approvedPhrases: (list: string[]) =>
      readDown.value ? Promise.reject(new Error("banco fora")) : real.approvedPhrases(list),
  };
});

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

  it("a que falhou só volta no dia seguinte para o job", async () => {
    await months.claimMonth(month, { onlyMissing: true });
    await months.failMonth(month, usage);
    expect(await row()).toMatchObject({ status: "failed", cost_micros: 110 });
    expect(await months.claimMonth(month, { onlyMissing: true })).toBe(false);
    await db`update platform_notice_months set claimed_at = now() - interval '1 day'`;
    expect(await months.claimMonth(month, { onlyMissing: true })).toBe(true);
  });

  it("o Admin tenta de novo no mesmo dia em que falhou", async () => {
    await months.claimMonth(month);
    await months.failMonth(month, usage);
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

  describe("avisos de todos os estabelecimentos usam o mês aprovado", () => {
    const sfx = Date.now();
    const january = {
      banks: {
        "hello.manha": ["Bom dia, {nome}, janeiro!", "Bom dia, {nome}, ano novo!", "Bom dia, {nome}, verão!"],
        opener: ["Janeiro um.", "Janeiro dois.", "Janeiro três.", "Janeiro quatro.", "Janeiro cinco.", "Janeiro seis."],
        weekOpener: ["Semana de janeiro um.", "Semana de janeiro dois."],
        weekTip: ["Dica de janeiro um.", "Dica de janeiro dois."],
      },
      greetings: { "2027-01-01": ["Ano novo de janeiro. Com carinho, {salao}."] },
    };
    const december = {
      banks: {},
      greetings: { "2027-01-01": ["Ano novo de dezembro. Com carinho, {salao}."] },
    };

    type Salon = { id: string; name: string; owner: string; userId: string; endpoint: string; appt: (at: string) => Promise<void> };
    let a: Salon;
    let b: Salon;
    let core: typeof import("@/features/owner-notices/core");
    let jobs: typeof import("@/features/owner-notices/run");
    let client: typeof import("@/db/client");

    const sent: { endpoint: string; title: string; body: string }[] = [];
    const port = {
      send: async (s: { endpoint: string }, p: { title: string; body: string }) =>
        void sent.push({ endpoint: s.endpoint, ...p }),
    };
    const sentTo = (s: Salon) => sent.filter((x) => x.endpoint === s.endpoint);

    const salon = async (key: string, owner: string): Promise<Salon> => {
      const name = `Estúdio ${key} ${sfx}`;
      const userId = `frases-${key}-${sfx}`;
      const endpoint = `https://push.test/frases-${key}-${sfx}`;
      const [{ id }] = await db`insert into tenants (name, owner_name) values (${name}, ${owner}) returning id`;
      await db`insert into "user" (id, name, email, "createdAt") values (${userId}, ${owner}, ${userId + "@x.com"}, now())`;
      await db`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${id}, ${userId}, ${endpoint}, 'p', 'a')`;
      const [{ id: svc }] = await db`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Corte', 60, 8000) returning id`;
      const [{ id: prof }] = await db`insert into professionals (tenant_id, display_name, position) values (${id}, ${owner}, 0) returning id`;
      const [{ id: cli }] = await db`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Cliente', ${"+5511" + String(sfx).slice(-8) + key.length}) returning id`;
      const appt = async (at: string) => {
        const startsAt = new Date(at);
        await db`insert into appointments (tenant_id, professional_id, client_id, service_id, starts_at, ends_at, price_cents, status)
          values (${id}, ${prof}, ${cli}, ${svc}, ${startsAt}, ${new Date(startsAt.getTime() + 3_600_000)}, 8000, 'pending_confirmation')`;
      };
      return { id: id as string, name, owner, userId, endpoint, appt };
    };

    const approvedMonth = async (of: string, phrases: unknown) =>
      db`insert into platform_notice_months (month, status, phrases, approved_at, approved_by)
        values (${of + "-01"}, 'approved', ${JSON.stringify(phrases)}::text::jsonb, now(), 't')`;

    const runFor = async (s: Salon, now: string) => {
      const found = await months.approvedPhrases(["2026-12", "2027-01"]);
      await client.withTenant(s.id, (tx) =>
        core.runTenantNotices(
          tx,
          s.id,
          port,
          new Date(now),
          { name: s.name, ownerName: s.owner, city: null, state: null, latitude: null, longitude: null },
          { phrases: (date) => found.get(date.slice(0, 7)) ?? null, forecast: async () => null },
        ),
      );
    };
    const detailOf = async (s: Salon, kind: string) =>
      (await db`select detail from owner_notices where tenant_id = ${s.id} and kind = ${kind}`)[0]!.detail as string;

    beforeAll(async () => {
      client = await import("@/db/client");
      core = await import("@/features/owner-notices/core");
      jobs = await import("@/features/owner-notices/run");
      a = await salon("a", "Ana");
      b = await salon("bb", "Bia");
    });
    beforeEach(async () => {
      sent.length = 0;
      readDown.value = false;
      await db`delete from owner_notices where tenant_id in (${a.id}, ${b.id})`;
      await db`delete from appointments where tenant_id in (${a.id}, ${b.id})`;
    });
    afterAll(async () => {
      await db`delete from tenants where id in (${a.id}, ${b.id})`;
      await db`delete from "user" where id in (${a.userId}, ${b.userId})`;
    });

    // terça 05/01/2027, 08:00 em São Paulo
    const MORNING = "2027-01-05T11:00:00Z";

    it("cada estabelecimento recebe frases do mês com o próprio nome e a própria contagem", async () => {
      await approvedMonth("2027-01", january);
      await a.appt("2027-01-05T13:00:00Z");
      await b.appt("2027-01-05T13:00:00Z");
      await b.appt("2027-01-05T16:00:00Z");
      await jobs.runOwnerNotices(port, new Date(MORNING));
      for (const [s, count] of [[a, "1 cliente,"], [b, "2 clientes,"]] as const) {
        const [got] = sentTo(s);
        expect(got!.title).toMatch(new RegExp(`^Bom dia, ${s.owner}, (janeiro|ano novo|verão)! `));
        expect(got!.body).toMatch(/^Janeiro (um|dois|três|quatro|cinco|seis)\. /);
        expect(got!.body).toContain(count);
      }
    });

    it("em 31/12 a mensagem de Ano Novo é a do mês de janeiro, com o nome do estabelecimento", async () => {
      await approvedMonth("2026-12", december);
      await approvedMonth("2027-01", january);
      await runFor(a, "2026-12-31T15:00:00Z");
      expect(await detailOf(a, "holiday")).toBe(`Ano novo de janeiro. Com carinho, ${a.name}.`);
    });

    it("o roteiro da semana usa a abertura e a dica do mês, com os números do código", async () => {
      await approvedMonth("2027-01", january);
      await a.appt("2027-01-04T13:00:00Z");
      // domingo 03/01/2027, 19:30 em São Paulo
      await runFor(a, "2027-01-03T22:30:00Z");
      const lines = (await detailOf(a, "week")).split("\n");
      expect(lines[0]).toMatch(/^Semana de janeiro (um|dois)\. 1 cliente marcado até agora\.$/);
      expect(lines).toContain("Seg 04/01: 1 cliente");
      expect(lines.at(-1)).toMatch(/^Dica de janeiro (um|dois)\.$/);
    });

    const expectFixedMorning = () => {
      expect(sentTo(a)).toHaveLength(1);
      expect(sentTo(a)[0]!.title).toMatch(/^Bom dia, Ana! /);
      expect(sentTo(a)[0]!.body).not.toContain("Janeiro");
    };

    it("mês em rascunho não vale: sai a frase fixa", async () => {
      await approvedMonth("2027-01", january);
      await db`update platform_notice_months set status = 'draft', approved_at = null, approved_by = null`;
      await jobs.runOwnerNotices(port, new Date(MORNING));
      expectFixedMorning();
    });

    it("leitura do mês falhando não impede o aviso: sai a frase fixa", async () => {
      await approvedMonth("2027-01", january);
      readDown.value = true;
      await jobs.runOwnerNotices(port, new Date(MORNING));
      expectFixedMorning();
    });
  });
});
