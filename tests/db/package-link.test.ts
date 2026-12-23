// @vitest-environment node
import postgres from "postgres";
import { formatBRL } from "@/lib/dates";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const ids = vi.hoisted(() => ({ n: 0 }));
const failWith = vi.hoisted(() => ({ kind: null as null | "transient" | "offline" | "rejected" | "no_balance" | "paused" }));
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (_to: string, text: string) => {
      if (failWith.kind) {
        const m = await import("@/features/messaging/port");
        if (failWith.kind === "transient") throw new m.MessagingTransientError("503");
        if (failWith.kind === "offline") throw new m.MessagingOfflineError("off");
        if (failWith.kind === "no_balance" || failWith.kind === "paused") throw new m.MessagingQuotaError(failWith.kind);
        throw new m.MessagingRejectedError("no");
      }
      sent.push(text);
      return { id: `pl${++ids.n}` };
    },
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("link de pagamento do pacote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string;
  let m: typeof import("@/features/payments/package-link");
  const NOW = new Date("2031-03-05T15:00:00Z"); // 12:00 BRT, fora do horário de silêncio

  const pkg = async (
    over: { linkAt?: Date | null; cancelled?: boolean; awaiting?: number | null; name?: string } = {},
  ) => {
    const awaiting = over.awaiting === undefined ? 22500 : over.awaiting;
    const [p] = await admin`insert into client_packages
      (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, awaiting_cents, link_at, cancelled_at)
      values (${T}, ${C}, ${over.name ?? "5 Escovas"}, ${S}, ${[S]}::uuid[], 5, 22500, '2031-03-05', ${awaiting},
        ${over.linkAt ?? null}, ${over.cancelled ? NOW : null}) returning id`;
    return p.id as string;
  };
  const state = async (id: string) =>
    (await admin`select link_at, link_sent_at, cancelled_at from client_packages where id = ${id}`)[0];
  const charges = async (id: string) =>
    admin`select id, kind, status, amount_cents, tenant_id, appointment_id from payments_online where client_package_id = ${id}`;
  const pushes = () => {
    const calls: { title: string; body: string }[] = [];
    return { calls, port: { send: async (_s: unknown, p: { title: string; body: string }) => void calls.push(p) } };
  };

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    m = await import("@/features/payments/package-link");
    admin = postgres(url!, { max: 2 });
  });
  beforeEach(async () => {
    sent.length = 0;
    failWith.kind = null;
    await admin`delete from tenants`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance) values ('Studio Pacote','mercadopago','pkglink') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,5000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  it("texto exato", () => {
    expect(
      m.packageLinkText({ firstName: "Ana", packageName: "5 Escovas", cents: 22500 }, "https://x/p/t"),
    ).toBe(
      `Oi, Ana! Seu pacote de 5 escovas está reservado. Pague ${formatBRL(22500)} por Pix ou cartão para liberar as sessões:
https://x/p/t`,
    );
  });

  it("texto tira o prefixo \"pacote\" do nome", () => {
    const t = (packageName: string) => m.packageLinkText({ firstName: "Ana", packageName, cents: 22500 }, "u");
    expect(t("  Pacote Limpeza ")).toContain("Seu pacote de limpeza está");
    expect(t("Natal")).toContain("Seu pacote de natal está");
  });

  it("sendPackageLinkNow envia 1 mensagem, abre cobrança do pacote e grava link_sent_at", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("https://app.teste/p/");
    expect(sent[0]).toContain(formatBRL(22500));
    const s = await state(id);
    expect(s.link_at).toBeNull();
    expect(new Date(s.link_sent_at).toISOString()).toBe(NOW.toISOString());
    const cs = await charges(id);
    expect(cs).toHaveLength(1);
    expect(cs[0]).toMatchObject({ kind: "package", status: "open", amount_cents: 22500, appointment_id: null, tenant_id: T });
    expect(Number((await admin`select count(*) from messages where tenant_id = ${T}`)[0].count)).toBe(1);
  });

  it("segunda chamada dentro de 60 s não envia; depois reaproveita a cobrança", async () => {
    const id = await pkg();
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("sent");
    expect(await m.sendPackageLinkNow(T, id, new Date(NOW.getTime() + 30_000))).toBe("not_pending");
    expect(sent).toHaveLength(1);
    expect(await m.sendPackageLinkNow(T, id, new Date(NOW.getTime() + 61_000))).toBe("sent");
    expect(sent).toHaveLength(2);
    expect(await charges(id)).toHaveLength(1);
  });

  it("falha do WhatsApp não deixa cobrança nova nem trava", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    failWith.kind = "transient";
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("whatsapp_unavailable");
    expect(await charges(id)).toHaveLength(0);
    expect((await state(id)).link_sent_at).toBeNull();
    failWith.kind = "offline";
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("send_failed");
    expect(await charges(id)).toHaveLength(0);
  });

  it("sem saldo ou com envios pausados: o resultado diz o motivo, não a conexão", async () => {
    const id = await pkg();
    failWith.kind = "no_balance";
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("messages_exhausted");
    failWith.kind = "paused";
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("messages_paused");
    expect((await state(id)).link_sent_at).toBeNull();
  });

  it("salão gupshup não manda o link pela instância antiga da Evolution", async () => {
    await admin`update tenants set whatsapp_provider = 'gupshup' where id = ${T}`;
    expect(await m.sendPackageLinkNow(T, await pkg(), NOW)).toBe("send_failed");
    expect(sent).toHaveLength(0);
  });

  it("não envia pacote pago, cancelado, sem telefone ou fora do Mercado Pago", async () => {
    expect(await m.sendPackageLinkNow(T, await pkg({ awaiting: null }), NOW)).toBe("not_pending");
    expect(await m.sendPackageLinkNow(T, await pkg({ cancelled: true }), NOW)).toBe("not_pending");
    const id = await pkg();
    await admin`update clients set phone_e164 = null where id = ${C}`;
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("no_phone");
    await admin`update clients set phone_e164 = '+5511977771111'`;
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    expect(await m.sendPackageLinkNow(T, id, NOW)).toBe("no_mercadopago");
    expect(sent).toHaveLength(0);
    expect((await state(id)).link_sent_at).toBeNull();
  });

  it("varredor envia só os vencidos", async () => {
    const due = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    const later = await pkg({ linkAt: new Date(NOW.getTime() + 3_600_000) });
    const none = await pkg();
    expect(await m.sendDuePackageLinks(T, NOW)).toBe(1);
    expect(sent).toHaveLength(1);
    expect((await state(due)).link_sent_at).not.toBeNull();
    expect((await state(later)).link_at).not.toBeNull();
    expect((await state(none)).link_sent_at).toBeNull();
    expect(await m.sendDuePackageLinks(T, NOW)).toBe(0);
  });

  it("varredor ignora pacote cancelado", async () => {
    await pkg({ linkAt: new Date(NOW.getTime() - 1000), cancelled: true });
    expect(await m.sendDuePackageLinks(T, NOW)).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("cancelamento concorrente (linha travada) → nada enviado", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    const other = postgres(url!, { max: 1 });
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const locked = other.begin(async (q) => {
      await q`select id from client_packages where id = ${id} for update`;
      await q`update client_packages set cancelled_at = now() where id = ${id}`;
      await held;
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(await m.sendDuePackageLinks(T, NOW)).toBe(0);
    release();
    await locked;
    await other.end();
    expect(await m.sendDuePackageLinks(T, NOW)).toBe(0);
    expect(sent).toHaveLength(0);
    expect(await charges(id)).toHaveLength(0);
  });

  it("whatsapp_unavailable reagenda +5 min e segue agendado", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    failWith.kind = "transient";
    expect(await m.sendDuePackageLinks(T, NOW)).toBe(0);
    expect(new Date((await state(id)).link_at).toISOString()).toBe(new Date(NOW.getTime() + 5 * 60_000).toISOString());
    failWith.kind = null;
    expect(await m.sendDuePackageLinks(T, new Date(NOW.getTime() + 5 * 60_000))).toBe(1);
  });

  it("outro erro: link_at fica nulo e o dono recebe push", async () => {
    const id = await pkg({ linkAt: new Date(NOW.getTime() - 1000) });
    await admin`insert into "user" (id, name, email) values ('u1', 'Dona', 'u1@t.test') on conflict do nothing`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, 'u1', 'e1', 'p', 'a')`;
    failWith.kind = "offline";
    const p = pushes();
    expect(await m.sendDuePackageLinks(T, NOW, p.port)).toBe(0);
    const s = await state(id);
    expect(s.link_at).toBeNull();
    expect(s.link_sent_at).toBeNull();
    expect(sent).toHaveLength(0);
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].title).toBe("O link do pacote de Ana não saiu");
  });
});
