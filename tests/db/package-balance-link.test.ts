// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentGateway } from "@/features/payments/gateway";
import { formatBRL } from "@/lib/dates";

const sent = vi.hoisted(() => [] as string[]);
const ids = vi.hoisted(() => ({ n: 0 }));
const failWith = vi.hoisted(() => ({ kind: null as null | "transient" | "offline" }));
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (_to: string, text: string) => {
      if (failWith.kind) {
        const m = await import("@/features/messaging/port");
        throw failWith.kind === "transient" ? new m.MessagingTransientError("503") : new m.MessagingOfflineError("off");
      }
      sent.push(text);
      return { id: `pb${++ids.n}` };
    },
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("link do restante do pacote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string;
  let m: typeof import("@/features/payments/package-link");
  let sync: typeof import("@/features/payments/sync-run");
  const NOW = new Date("2031-03-05T15:00:00Z"); // 12:00 BRT
  const LATER = new Date(NOW.getTime() + 49 * 3_600_000);
  const gw = {} as PaymentGateway;

  const pkg = async (
    over: { linkAt?: Date | null; cancelled?: boolean; awaiting?: number | null; balance?: number | null } = {},
  ) => {
    const awaiting = over.awaiting === undefined ? null : over.awaiting;
    const balance = over.balance === undefined ? 10500 : over.balance;
    const [p] = await admin`insert into client_packages
      (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, awaiting_cents,
       balance_cents, balance_link_at, cancelled_at)
      values (${T}, ${C}, '5 Escovas', ${S}, ${[S]}::uuid[], 5, 22500, '2031-03-05', ${awaiting},
        ${balance}, ${over.linkAt ?? null}, ${over.cancelled ? NOW : null}) returning id`;
    return p.id as string;
  };
  const state = async (id: string) =>
    (await admin`select balance_link_at, balance_link_sent_at, link_at, link_sent_at from client_packages where id = ${id}`)[0];
  const pushes = () => {
    const calls: { title: string; body: string; tag?: string }[] = [];
    return { calls, port: { send: async (_s: unknown, p: { title: string; body: string }) => void calls.push(p) } };
  };

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    m = await import("@/features/payments/package-link");
    sync = await import("@/features/payments/sync-run");
    admin = postgres(url!, { max: 2 });
  });
  beforeEach(async () => {
    sent.length = 0;
    failWith.kind = null;
    await admin`delete from tenants`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance) values ('Studio Restante','mercadopago','pbl') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,5000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    await admin`insert into "user" (id, name, email) values ('u1', 'Dona', 'u1@t.test') on conflict do nothing`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, 'u1', 'e1', 'p', 'a')`;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  it("sendPackageBalanceLinkNow envia o texto do restante, abre a cobrança e grava balance_link_sent_at", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    expect(await m.sendPackageBalanceLinkNow(T, id, NOW)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(`Falta ${formatBRL(10500)} do seu pacote de 5 escovas`);
    expect(sent[0]).toContain("https://app.teste/p/");
    const s = await state(id);
    expect(s.balance_link_at).toBeNull();
    expect(new Date(s.balance_link_sent_at).toISOString()).toBe(NOW.toISOString());
    expect(s.link_sent_at).toBeNull();
    const cs = await admin`select kind, status, amount_cents from payments_online where client_package_id = ${id}`;
    expect(cs).toHaveLength(1);
    expect(cs[0]).toMatchObject({ kind: "package_balance", status: "open", amount_cents: 10500 });
  });

  it("segunda chamada dentro de 60 s não envia", async () => {
    const id = await pkg();
    expect(await m.sendPackageBalanceLinkNow(T, id, NOW)).toBe("sent");
    expect(await m.sendPackageBalanceLinkNow(T, id, new Date(NOW.getTime() + 30_000))).toBe("not_pending");
    expect(sent).toHaveLength(1);
  });

  it("not_pending: sem restante, cancelado ou pacote ainda aguardando o sinal", async () => {
    expect(await m.sendPackageBalanceLinkNow(T, await pkg({ balance: null }), NOW)).toBe("not_pending");
    expect(await m.sendPackageBalanceLinkNow(T, await pkg({ cancelled: true }), NOW)).toBe("not_pending");
    expect(await m.sendPackageBalanceLinkNow(T, await pkg({ awaiting: 12000 }), NOW)).toBe("not_pending");
    expect(sent).toHaveLength(0);
  });

  it("varredor manda só o vencido e com pacote ativo (pendente fica)", async () => {
    const due = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    const later = await pkg({ linkAt: new Date(NOW.getTime() + 3_600_000) });
    const pending = await pkg({ linkAt: new Date(NOW.getTime() - 1000), awaiting: 12000 });
    expect(await m.sendDuePackageBalanceLinks(T, NOW)).toBe(1);
    expect(sent).toHaveLength(1);
    expect((await state(due)).balance_link_sent_at).not.toBeNull();
    expect((await state(later)).balance_link_at).not.toBeNull();
    expect((await state(pending)).balance_link_at).not.toBeNull();
    expect((await state(pending)).balance_link_sent_at).toBeNull();
    expect(await m.sendDuePackageBalanceLinks(T, NOW)).toBe(0);
  });

  it("o varredor do sinal não toca no link do restante", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    expect(await m.sendDuePackageLinks(T, NOW)).toBe(0);
    expect((await state(id)).balance_link_at).not.toBeNull();
  });

  it("WhatsApp indisponível reagenda em 5 min", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    failWith.kind = "transient";
    expect(await m.sendDuePackageBalanceLinks(T, NOW)).toBe(0);
    expect(new Date((await state(id)).balance_link_at).toISOString()).toBe(new Date(NOW.getTime() + 5 * 60_000).toISOString());
    failWith.kind = null;
    expect(await m.sendDuePackageBalanceLinks(T, new Date(NOW.getTime() + 5 * 60_000))).toBe(1);
  });

  it("outro erro: agenda zerada e a dona recebe o aviso", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    failWith.kind = "offline";
    const p = pushes();
    expect(await m.sendDuePackageBalanceLinks(T, NOW, p.port)).toBe(0);
    expect((await state(id)).balance_link_at).toBeNull();
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].title).toBe("O link do restante do pacote de Ana não saiu");
  });

  it("link do restante vencido com restante aberto: um push; pago ou cancelado: silêncio", async () => {
    const send = async (id: string) => {
      await m.sendPackageBalanceLinkNow(T, id, NOW);
      await admin`update payments_online set created_at = ${new Date(NOW.getTime() - 3_600_000)} where client_package_id = ${id}`;
    };
    const id = await pkg();
    await send(id);
    const p = pushes();
    expect(await sync.runPaymentsSync(gw, LATER, p.port)).toMatchObject({ expired: 1 });
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].title).toBe("Restante do pacote de Ana em aberto");
    expect(p.calls[0].body).toBe(
      `O link de ${formatBRL(10500)} venceu sem pagamento. Abra a carteira para reenviar ou marcar recebido.`,
    );
    // Cobrança do restante vencida não dispara o aviso do link do sinal
    expect(p.calls.some((c) => /link do pacote/.test(c.title))).toBe(false);

    const quiet = await pkg();
    await send(quiet);
    await admin`update client_packages set balance_cents = null where id = ${quiet}`;
    const p2 = pushes();
    await sync.runPaymentsSync(gw, LATER, p2.port);
    expect(p2.calls).toHaveLength(0);
  });
});
