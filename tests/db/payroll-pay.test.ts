// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Me = { userId: string; tenantId: string; role: "owner" | "admin" | "professional"; professionalId: string | null };
let me: Me = { userId: "dona", tenantId: "", role: "owner", professionalId: null };
vi.mock("@/lib/tenant", () => ({
  requireTenant: vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" })),
  requireWritableTenant: vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" })),
  findMembership: vi.fn(async () => (me.userId ? { ...me } : null)),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const image = (head: number[], size = 200) => new Uint8Array(Array.from({ length: size }, (_, i) => head[i] ?? 7));

/** Marcar pago, comprovante, desfazer, rota do comprovante e retenção (Task 5). Cada teste cria o próprio fechamento. */
d("fechamento: pagamento e comprovante (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, bia: string, carla: string;
  let actions: typeof import("@/features/payroll/actions");
  let route: typeof import("@/app/api/payroll/receipts/[id]/route");
  let retention: typeof import("@/features/retention/run");
  const sfx = Date.now();
  let n = 0;

  const at = (date: string) => vi.setSystemTime(new Date(`${date}T15:00:00-03:00`));
  const asOwner = () => (me = { userId: "dona", tenantId: T, role: "owner", professionalId: null });

  /** Fechamento com uma linha a pagar para a Bia e outra para a Carla. */
  const closing = async () => {
    // Um dia de período por teste (único por salão), todos a menos de 31 dias de 16/12
    const start = `2026-12-${String(1 + n++).padStart(2, "0")}`;
    const end = start;
    const [{ id }] = await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${T}, ${start}, ${end}, 'dona') returning id`;
    const line = async (pro: string, total: number) =>
      (await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
        values (${T}, ${id}, ${pro}, 'partner', 1, ${total}, ${total}, 0, 0, ${total}, 'pay', '{}'::jsonb) returning id`)[0]!.id as string;
    return { id: id as string, start, end, bia: await line(bia, 142400), carla: await line(carla, 161700) };
  };
  const form = (o: Record<string, string | File | undefined> = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ method: "pix", date: "2026-12-16", ...o })) if (v !== undefined) f.set(k, v);
    return f;
  };
  const file = (bytes: Uint8Array, type: string, name = "c.png") => new File([bytes as BlobPart], name, { type });
  const lineRow = async (id: string) => (await admin`select * from payroll_lines where id = ${id}`)[0]!;
  const status = async (id: string) => (await admin`select status from payroll_closings where id = ${id}`)[0]!.status;
  const receipts = (lineId: string) => admin`select id, mime, size from payroll_receipts where line_id = ${lineId}`;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    actions = await import("@/features/payroll/actions");
    route = await import("@/app/api/payroll/receipts/[id]/route");
    retention = await import("@/features/retention/run");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Paga " + sfx}) returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values (${"Outro Paga " + sfx}) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',0) returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Carla',1) returning id`;
  });
  beforeEach(() => {
    at("2026-12-16");
    asOwner();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin.end();
  });

  it("paga sem comprovante: grava forma, data e observação; o fechamento segue aberto", async () => {
    const c = await closing();
    expect(await actions.markPaid(c.bia, form({ method: "cash", note: "  em mãos  " }))).toMatchObject({ ok: true });
    expect(await lineRow(c.bia)).toMatchObject({ status: "paid", paid_method: "cash", note: "em mãos", paid_by: "dona" });
    expect(await receipts(c.bia)).toHaveLength(0);
    expect(await status(c.id)).toBe("open");
    expect((await lineRow(c.carla)).status).toBe("due");
  });

  it("paga com comprovante: guarda a imagem e as duas linhas pagas liquidam o fechamento", async () => {
    const c = await closing();
    const png = image(PNG);
    expect(await actions.markPaid(c.bia, form({ receipt: file(png, "image/png") }))).toMatchObject({ ok: true });
    const [r] = await receipts(c.bia);
    expect(r).toMatchObject({ mime: "image/png", size: 200 });
    expect(await actions.markPaid(c.carla, form({ date: "2026-12-10" }))).toMatchObject({ ok: true });
    expect(await status(c.id)).toBe("settled");
    // data escolhida vira o paid_at (meio-dia, fuso do salão)
    expect((await lineRow(c.carla)).paid_at.toISOString()).toBe("2026-12-10T15:00:00.000Z");
  });

  it("comprovante inválido não salva nada e a linha continua a pagar", async () => {
    const c = await closing();
    const big = image(PNG, 3 * 1024 * 1024);
    const cases: [string, File][] = [
      ["3 MB", file(big, "image/png")],
      ["pdf", file(new TextEncoder().encode("%PDF-1.7 ..."), "application/pdf", "c.pdf")],
      ["tipo diz png, bytes são texto", file(new TextEncoder().encode("<html>oi</html>"), "image/png")],
      ["tipo diz png, bytes são jpeg", file(image([0xff, 0xd8, 0xff]), "image/png")],
    ];
    for (const [, f] of cases) {
      expect(await actions.markPaid(c.bia, form({ receipt: f }))).toMatchObject({ ok: false, code: "RECEIPT_INVALID" });
      expect((await lineRow(c.bia)).status).toBe("due");
      expect(await receipts(c.bia)).toHaveLength(0);
    }
    // sem o arquivo, o mesmo pagamento passa
    expect(await actions.markPaid(c.bia, form())).toMatchObject({ ok: true });
  });

  it("pagar de novo é ALREADY_PAID, também em paralelo", async () => {
    const c = await closing();
    const [a, b] = await Promise.all([actions.markPaid(c.bia, form()), actions.markPaid(c.bia, form())]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect([a, b].find((r) => !r.ok)).toMatchObject({ code: "ALREADY_PAID" });
    expect(await actions.markPaid(c.bia, form())).toMatchObject({ ok: false, code: "ALREADY_PAID" });
  });

  it("entrada estrita: método, data (futura, antiga, formato), observação, id e corpo", async () => {
    const c = await closing();
    const bad: [string, FormData][] = [
      ["método", form({ method: "boleto" })],
      ["sem método", form({ method: undefined })],
      ["data futura", form({ date: "2026-12-17" })],
      ["data de mais de 31 dias antes do fim do período", form({ date: "2026-10-01" })],
      ["data em outro formato", form({ date: "16/12/2026" })],
      ["data impossível", form({ date: "2026-02-31" })],
      ["observação grande", form({ note: "x".repeat(201) })],
      ["receipt que não é arquivo", form({ receipt: "texto" })],
    ];
    for (const [, f] of bad) expect(await actions.markPaid(c.bia, f)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.markPaid("nao-e-id", form())).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.markPaid(c.bia, {} as FormData)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.markPaid(crypto.randomUUID(), form())).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect((await lineRow(c.bia)).status).toBe("due");
  });

  it("gerente e profissional: FORBIDDEN; linha de outro salão não existe", async () => {
    const c = await closing();
    for (const role of ["admin", "professional"] as const) {
      me = { userId: "u", tenantId: T, role, professionalId: role === "professional" ? bia : null };
      expect(await actions.markPaid(c.bia, form())).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await actions.undoPaid(c.bia, "x")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    me = { userId: "dona", tenantId: X, role: "owner", professionalId: null };
    expect(await actions.markPaid(c.bia, form())).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect((await lineRow(c.bia)).status).toBe("due");
  });

  it("desfazer no mesmo dia: volta a pagar, apaga o comprovante e reabre o fechamento", async () => {
    const c = await closing();
    await actions.markPaid(c.bia, form({ receipt: file(image(PNG), "image/png") }));
    await actions.markPaid(c.carla, form());
    expect(await status(c.id)).toBe("settled");
    expect(await actions.undoPaid(c.bia, "Pix na conta errada")).toMatchObject({ ok: true });
    expect(await lineRow(c.bia)).toMatchObject({ status: "due", paid_at: null, paid_by: null, paid_method: null });
    expect(await receipts(c.bia)).toHaveLength(0);
    expect(await status(c.id)).toBe("open");
    expect(await actions.undoPaid(c.bia, "de novo")).toMatchObject({ ok: false, code: "NOT_FOUND" }); // já está a pagar
    expect(await actions.undoPaid(c.carla, "")).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("desfazer no dia seguinte: UNDO_EXPIRED e nada muda", async () => {
    const c = await closing();
    await actions.markPaid(c.bia, form({ receipt: file(image(PNG), "image/png") }));
    at("2026-12-17");
    expect(await actions.undoPaid(c.bia, "tarde demais")).toMatchObject({ ok: false, code: "UNDO_EXPIRED" });
    expect((await lineRow(c.bia)).status).toBe("paid");
    expect(await receipts(c.bia)).toHaveLength(1);
  });

  describe("rota do comprovante", () => {
    const get = (id: string) => route.GET(new Request("http://x/api"), { params: Promise.resolve({ id }) } as never);
    let c: Awaited<ReturnType<typeof closing>>;
    let rid: string;
    beforeAll(async () => {
      asOwner();
      c = await closing();
      await actions.markPaid(c.bia, form({ receipt: file(image(PNG), "image/png") }));
      rid = (await receipts(c.bia))[0]!.id;
    });

    it("a própria profissional e a dona leem, com cabeçalhos de não guardar", async () => {
      me = { userId: "u1", tenantId: T, role: "professional", professionalId: bia };
      for (const who of [me, { userId: "dona", tenantId: T, role: "owner", professionalId: null } as Me]) {
        me = who;
        const res = await get(rid);
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toBe("image/png");
        expect(res.headers.get("Cache-Control")).toBe("private, no-store");
        expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
        expect((await res.arrayBuffer()).byteLength).toBe(200);
      }
    });

    it("outra profissional, gerente, outro salão, id inexistente e id inválido: o mesmo 404", async () => {
      const outsiders: Me[] = [
        { userId: "u2", tenantId: T, role: "professional", professionalId: carla },
        { userId: "u3", tenantId: T, role: "professional", professionalId: null },
        { userId: "u4", tenantId: T, role: "admin", professionalId: null },
        { userId: "u5", tenantId: X, role: "owner", professionalId: null },
      ];
      const bodies = new Set<string>();
      for (const who of outsiders) {
        me = who;
        const res = await get(rid);
        expect(res.status).toBe(404);
        expect(res.headers.get("Cache-Control")).toBe("private, no-store");
        bodies.add(await res.text());
      }
      asOwner();
      for (const id of [crypto.randomUUID(), "x", "../../etc/passwd"]) expect((await get(id)).status).toBe(404);
      expect(bodies.size).toBe(1);
    });

    it("sem sessão: 401", async () => {
      me = { userId: "", tenantId: "", role: "owner", professionalId: null };
      expect((await get(rid)).status).toBe(401);
    });
  });

  it("retenção: comprovante de 5 anos e 1 dia sai, o de 4 anos fica, a linha do pagamento permanece", async () => {
    const c = await closing();
    await actions.markPaid(c.bia, form({ receipt: file(image(PNG), "image/png") }));
    await actions.markPaid(c.carla, form({ receipt: file(image(PNG), "image/png") }));
    await admin`update payroll_receipts set created_at = ${new Date(Date.UTC(2021, 11, 15, 12)).toISOString()} where line_id = ${c.bia}`; // 5 anos e 1 dia antes de 16/12/2026
    await admin`update payroll_receipts set created_at = ${new Date(Date.UTC(2022, 11, 16, 12)).toISOString()} where line_id = ${c.carla}`; // 4 anos
    const r = await retention.runRetention(new Date("2026-12-16T15:00:00-03:00"));
    expect(r.payrollReceipts).toBe(1);
    expect(await receipts(c.bia)).toHaveLength(0);
    expect(await receipts(c.carla)).toHaveLength(1);
    expect((await lineRow(c.bia)).status).toBe("paid");
  });
});
