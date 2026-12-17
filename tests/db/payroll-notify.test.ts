// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let me = { userId: "dona", tenantId: "", role: "owner" as "owner" | "admin" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

type Sent = { endpoint: string; title: string; body: string; url: string };
const port = { sent: [] as Sent[], fail: false };
vi.mock("@/features/push/webpush", () => ({
  pushFromEnv: () => ({
    send: async (sub: { endpoint: string }, p: { title: string; body: string; url: string }) => {
      if (port.fail) throw new Error("push fora do ar");
      port.sent.push({ endpoint: sub.endpoint, title: p.title, body: p.body, url: p.url });
    },
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Avisos do fechamento e do pagamento: só a login da profissional da linha, nunca dona/gerente, e sem desfazer nada. */
d("fechamento: avisos à profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, closingId: string;
  const pro: Record<string, string> = {};
  const line: Record<string, string> = {};
  const sfx = Date.now();
  let actions: typeof import("@/features/payroll/actions");
  let notify: typeof import("@/features/payroll/notify");
  const ep = (user: string) => `https://push.test/${sfx}/${user}`;
  const sentTo = () => port.sent.map((s) => s.endpoint.split("/").pop()).sort();
  const at = (date: string) => vi.setSystemTime(new Date(`${date}T15:00:00-03:00`));

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    actions = await import("@/features/payroll/actions");
    notify = await import("@/features/payroll/notify");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Avisos " + sfx}) returning id`;
    me = { ...me, tenantId: T };
    const mk = async (name: string, fields: Record<string, unknown>) =>
      ((await admin`insert into professionals ${admin({ tenant_id: T, display_name: name, position: 0, terms_saved_at: new Date(), ...fields })} returning id`)[0]!.id) as string;
    pro.dona = await mk("Dona", { bond: "employee" }); // a profissional da própria dona fica fora do fechamento
    pro.bia = await mk("Bia", { bond: "partner", salon_pct: 60 });
    pro.carla = await mk("Carla", { bond: "employee", commission_pct: 50 });
    pro.rita = await mk("Rita", { bond: "rent", rent_cents: 90000, rent_period: "month" });
    pro.lu = await mk("Lu", { bond: "rent", rent_cents: 90000, rent_period: "month" }); // sem login

    // logins: dona, gerente, Bia, Carla, Rita (Lu não tem); todos com aparelho ligado
    const logins: [string, "owner" | "admin" | "professional", string | null][] = [
      ["dona", "owner", pro.dona!],
      ["gerente", "admin", null],
      ["bia", "professional", pro.bia!],
      ["carla", "professional", pro.carla!],
      ["rita", "professional", pro.rita!],
    ];
    for (const [id, role, professional] of logins) {
      const uid = `${id}-${sfx}`;
      await admin`insert into "user" (id, name, email) values (${uid}, ${id}, ${uid + "@x.com"})`;
      await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${uid}, ${T}, ${role}, ${professional})`;
      await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, ${uid}, ${ep(uid)}, 'k', 'a')`;
    }
    [{ id: closingId }] = await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${T}, '2026-12-01', '2026-12-15', 'dona') returning id`;
    const ln = async (key: string, bond: string, total: number, direction: string) =>
      (line[key] = (await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
        values (${T}, ${closingId}, ${pro[key]}, ${bond}, 1, 0, 0, 0, 0, ${total}, ${direction}, '{}'::jsonb) returning id`)[0]!.id);
    await ln("bia", "partner", 142400, "pay");
    await ln("carla", "employee", 161700, "pay");
    await ln("rita", "rent", 90000, "receive");
    await ln("lu", "rent", 90000, "receive");
  });
  beforeEach(() => {
    port.sent = [];
    port.fail = false;
    at("2026-12-16");
  });
  afterAll(async () => {
    vi.useRealTimers();
    await admin`delete from tenants where id = ${T}`;
    await admin`delete from "user" where id like ${"%-" + sfx}`;
    await admin.end();
  });

  it("notifyClosed: só as logins de Bia, Carla e Rita, com o texto exato; Lu sem login não quebra; dona e gerente não recebem", async () => {
    await notify.notifyClosed(T, closingId);
    expect(sentTo()).toEqual([`bia-${sfx}`, `carla-${sfx}`, `rita-${sfx}`]);
    const byUser = (u: string) => port.sent.find((s) => s.endpoint === ep(`${u}-${sfx}`))!;
    expect(byUser("bia")).toMatchObject({ title: "Seu fechamento está pronto", body: "1 a 15 dez: R$ 1.424", url: `/meus-numeros?fechamento=${closingId}` });
    expect(byUser("carla").body).toBe("1 a 15 dez: R$ 1.617");
    expect(byUser("rita").body).toBe("1 a 15 dez: aluguel R$ 900");
  });

  it("valor com centavos mantém a vírgula", async () => {
    await admin`update payroll_lines set total_cents = 142450 where id = ${line.bia}`;
    await notify.notifyClosed(T, closingId);
    expect(port.sent.find((s) => s.endpoint === ep(`bia-${sfx}`))!.body).toBe("1 a 15 dez: R$ 1.424,50");
    await admin`update payroll_lines set total_cents = 142400 where id = ${line.bia}`;
  });

  it("notifyPaid: 'Pagamento registrado' só para a profissional da linha, com a forma por extenso", async () => {
    for (const [method, word] of [["pix", "Pix"], ["cash", "dinheiro"], ["transfer", "transferência"], ["other", "outro"]] as const) {
      port.sent = [];
      await admin`update payroll_lines set status = 'paid', paid_method = ${method} where id = ${line.bia}`;
      await notify.notifyPaid(T, line.bia!);
      expect(port.sent).toEqual([
        { endpoint: ep(`bia-${sfx}`), title: "Pagamento registrado", body: `R$ 1.424 via ${word}`, url: `/meus-numeros?fechamento=${closingId}` },
      ]);
    }
    port.sent = [];
    await notify.notifyPaid(T, line.lu!); // sem login: nada, sem erro
    expect(port.sent).toEqual([]);
    await admin`update payroll_lines set status = 'due', paid_method = null where id = ${line.bia}`;
  });

  it("porta que falha não quebra os avisos nem lança", async () => {
    port.fail = true;
    await expect(notify.notifyClosed(T, closingId)).resolves.toBeUndefined();
    await expect(notify.notifyPaid(T, line.bia!)).resolves.toBeUndefined();
  });

  it("closePeriod e markPaid avisam depois do commit; com push fora do ar o fechamento e o pagamento ficam gravados", async () => {
    const [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli',${"+5511" + String(sfx).slice(-9)}) returning id`;
    const [{ id: a }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${pro.bia}, '2026-12-20T10:00:00-03:00', '2026-12-20T11:00:00-03:00', 10000, 'done') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions) values (${T}, ${cli}, ${a}, 'payment', 10000, 0)`;
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, true, 'semimonthly')`;
    at("2026-12-31");
    me = { userId: "dona", tenantId: T, role: "owner", professionalId: null };

    port.fail = true;
    const closed = await actions.closePeriod({ early: true, professionalId: pro.bia!, periodStart: "2026-12-16" });
    expect(closed).toMatchObject({ ok: true });
    const [l] = await admin`select id from payroll_lines where closing_id = ${(closed as { data: { closingId: string } }).data.closingId} and professional_id = ${pro.bia}`;
    const f = new FormData();
    f.set("method", "pix");
    f.set("date", "2026-12-31");
    expect(await actions.markPaid(l!.id, f)).toMatchObject({ ok: true });
    expect((await admin`select status from payroll_lines where id = ${l!.id}`)[0]!.status).toBe("paid");
    expect(port.sent).toEqual([]);

    // com o push no ar, o mesmo caminho avisa a Bia
    port.fail = false;
    await actions.undoPaid(l!.id, "teste");
    await actions.markPaid(l!.id, f);
    expect(port.sent).toEqual([expect.objectContaining({ endpoint: ep(`bia-${sfx}`), title: "Pagamento registrado", body: "R$ 40 via Pix" })]);
  });
});
