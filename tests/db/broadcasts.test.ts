// @vitest-environment node
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { MessagingPort } from "@/features/messaging/port";
import { MessagingOfflineError, MessagingRejectedError, MessagingTransientError } from "@/features/messaging/port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Divulgação: autorização, fila e envio (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let store: typeof import("@/features/broadcasts/store");
  let send: typeof import("@/features/broadcasts/send");
  const MON_10H = new Date("2031-01-06T13:00:00Z"); // segunda, 10h em Brasília
  const SUN_10H = new Date("2031-01-05T13:00:00Z");

  const phone = (n: number) => `+55119888${String(n).padStart(5, "0")}`;
  const client = async (tenant: string, name: string, n: number, consent = true) => {
    const [{ id }] = await admin`insert into clients (tenant_id,name,phone_e164,promo_consent_at,promo_consent_source)
      values (${tenant},${name},${phone(n)},${consent ? new Date() : null},${consent ? "owner" : null}) returning id`;
    return id as string;
  };
  const port = (fn?: (to: string, text: string) => void): MessagingPort & { sent: string[] } => {
    const sent: string[] = [];
    return {
      sent,
      sendText: async (to, text) => {
        fn?.(to, text);
        sent.push(text);
        return { id: `wa-${sent.length}-${Math.random()}` };
      },
      // A divulgação é texto livre (sendText); o aviso com modelo não entra neste caminho
      sendNotice: async () => ({ id: null }),
    };
  };
  const run = (p: MessagingPort, now = MON_10H) => withTenant(T, (tx) => send.sendDueBroadcasts(tx, T, p, now));
  const create = (body = "Oi, {nome}! 15% hoje.") => withTenant(T, (tx) => store.createBroadcast(tx, T, body, MON_10H));

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    store = await import("@/features/broadcasts/store");
    send = await import("@/features/broadcasts/send");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name, plan) values ('Salão Divulga', 'empresa') returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name, plan) values ('Outro Divulga', 'empresa') returning id`;
    await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Prof 1',0)`;
  });
  beforeEach(async () => {
    await admin`delete from broadcasts where tenant_id in (${T}, ${T2})`;
    await admin`delete from messages where tenant_id in (${T}, ${T2})`;
    await admin`delete from clients where tenant_id in (${T}, ${T2})`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${T2})`;
    await admin.end();
  });

  it("autorização grava data e origem, não troca o registro original e some ao desautorizar", async () => {
    const c = await client(T, "Ana", 1, false);
    expect(await withTenant(T, (tx) => store.setPromoConsent(tx, c, true, "owner", MON_10H))).toBe("ok");
    await withTenant(T, (tx) => store.setPromoConsent(tx, c, true, "link", SUN_10H));
    const [row] = await admin`select promo_consent_at, promo_consent_source from clients where id = ${c}`;
    expect(row.promo_consent_source).toBe("owner");
    expect(new Date(row.promo_consent_at).toISOString()).toBe(MON_10H.toISOString());
    await withTenant(T, (tx) => store.setPromoConsent(tx, c, false, "owner"));
    const [off] = await admin`select promo_consent_at, promo_consent_source from clients where id = ${c}`;
    expect(off).toEqual({ promo_consent_at: null, promo_consent_source: null });
  });

  it("o banco recusa data sem origem", async () => {
    const [{ id }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'X',${phone(2)}) returning id`;
    await expect(admin`update clients set promo_consent_at = now() where id = ${id}`).rejects.toThrow();
  });

  it("a lista tem só quem autorizou e não deu SAIR, e a prévia mostra a franquia", async () => {
    await client(T, "Ana", 1);
    await client(T, "Bia", 2, false); // não autorizou
    const c = await client(T, "Cris", 3);
    await admin`update clients set opted_out_at = now() where id = ${c}`;
    await client(T2, "Outra", 4); // outro salão
    const p = await withTenant(T, (tx) => store.previewBroadcast(tx, T, MON_10H));
    expect(p.recipients.map((r) => r.name)).toEqual(["Ana"]);
    expect(p.quota).toMatchObject({ limit: 400, used: 0, count: 1, fits: true });
  });

  it("não cria sem destinatária, com texto vazio nem passando da franquia", async () => {
    expect((await create()).ok).toBe(false);
    await client(T, "Ana", 1);
    expect(await create("   ")).toMatchObject({ ok: false, reason: "invalid_body" });
    const a = (await admin`select id from clients where tenant_id = ${T}`)[0].id;
    await admin`insert into messages (tenant_id,client_id,direction,kind,body,created_at)
      select ${T}, ${a}, 'out', 'reminder', 'x', ${MON_10H} from generate_series(1, 400)`;
    expect(await create()).toMatchObject({ ok: false, reason: "over_quota" });
  });

  it("só uma divulgação aberta por vez; cancelar libera", async () => {
    await client(T, "Ana", 1);
    const first = await create();
    expect(first.ok).toBe(true);
    expect(await create()).toMatchObject({ ok: false, reason: "already_sending" });
    if (first.ok) await withTenant(T, (tx) => store.cancelBroadcast(tx, first.broadcastId));
    expect((await create()).ok).toBe(true);
  });

  it("envia com o primeiro nome e o rodapé SAIR, grava a mensagem e fecha ao terminar", async () => {
    await client(T, "Ana Souza", 1);
    await create();
    const p = port();
    expect(await run(p)).toMatchObject({ sent: 1, failed: 0 });
    expect(p.sent[0]).toBe("Oi, Ana! 15% hoje.\n\nPara não receber mais novidades, responda SAIR.");
    const [m] = await admin`select kind, direction from messages where tenant_id = ${T}`;
    expect(m).toEqual({ kind: "promo", direction: "out" });
    expect((await admin`select status from broadcasts where tenant_id = ${T}`)[0].status).toBe("done");
    expect(await run(p)).toMatchObject({ sent: 0 });
  });

  it("fora do horário comercial nada sai", async () => {
    await client(T, "Ana", 1);
    await create();
    const p = port();
    expect(await run(p, SUN_10H)).toMatchObject({ sent: 0 });
    expect(p.sent).toHaveLength(0);
  });

  it("SAIR depois de confirmar: a cliente é pulada na hora do envio", async () => {
    const a = await client(T, "Ana", 1);
    await client(T, "Bia", 2);
    await create();
    await admin`update clients set opted_out_at = now(), promo_consent_at = null, promo_consent_source = null where id = ${a}`;
    const p = port();
    expect(await run(p)).toMatchObject({ sent: 1, skipped: 1 });
  });

  it("manda no máximo um lote por rodada", async () => {
    for (let i = 0; i < 25; i++) await client(T, `C${i}`, 10 + i);
    await create();
    const p = port();
    expect((await run(p)).sent).toBe(20);
    expect((await admin`select status from broadcasts where tenant_id = ${T}`)[0].status).toBe("sending");
    expect((await run(p)).sent).toBe(5);
    expect((await admin`select status from broadcasts where tenant_id = ${T}`)[0].status).toBe("done");
  });

  it("falha da porta: recusado marca failed e segue; instável e offline param o lote e mantêm na fila", async () => {
    await client(T, "Ana", 1);
    await client(T, "Bia", 2);
    await create();
    const rejecting: MessagingPort = {
      sendText: async () => {
        throw new MessagingRejectedError("400");
      },
      sendNotice: async () => ({ id: null }),
    };
    expect(await run(rejecting)).toMatchObject({ sent: 0, failed: 2 });
    await admin`delete from broadcasts where tenant_id = ${T}`;
    await create();
    const offline: MessagingPort = {
      sendText: async () => {
        throw new MessagingOfflineError("401");
      },
      sendNotice: async () => ({ id: null }),
    };
    expect(await run(offline)).toMatchObject({ sent: 0, offline: true });
    const transient: MessagingPort = {
      sendText: async () => {
        throw new MessagingTransientError("503");
      },
      sendNotice: async () => ({ id: null }),
    };
    expect(await run(transient)).toMatchObject({ sent: 0, offline: false });
    expect((await admin`select count(*)::int n from broadcast_recipients where status = 'pending'`)[0].n).toBe(2);
  });

  it("franquia acabando no meio: manda só o que cabe e deixa o resto na fila", async () => {
    await client(T, "Ana", 1);
    await client(T, "Bia", 2);
    await create();
    const a = (await admin`select id from clients where tenant_id = ${T} limit 1`)[0].id;
    await admin`insert into messages (tenant_id,client_id,direction,kind,body,created_at)
      select ${T}, ${a}, 'out', 'reminder', 'x', ${MON_10H} from generate_series(1, 399)`;
    const p = port();
    expect((await run(p)).sent).toBe(1);
    expect((await admin`select status from broadcasts where tenant_id = ${T}`)[0].status).toBe("sending");
  });

  describe("salão pago pela Bubbly (saldo único)", () => {
    let G: string;
    const billing = process.env.BILLING_ENABLED;
    const spend = (units: number) =>
      admin`insert into wa_usage (tenant_id, kind, units, franchise, status, created_at)
        values (${G}, 'notice', ${units}, 1200, 'sent', ${MON_10H})`;
    const createIn = () => withTenant(G, (tx) => store.createBroadcast(tx, G, "Oi!", MON_10H));

    beforeEach(async () => {
      process.env.BILLING_ENABLED = "true";
      [{ id: G }] = await admin`insert into tenants (name, plan, whatsapp_provider)
        values ('Salão Oficial', 'empresa', 'gupshup') returning id`;
      await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
        values (${G}, 'empresa_2_3', 'month', 'active', 9990)`;
      await spend(1180);
    });
    afterEach(async () => {
      process.env.BILLING_ENABLED = billing;
      await admin`delete from tenants where id = ${G}`;
    });

    it("cada cliente pesa 10: 3 não cabem em 20 e 2 cabem", async () => {
      await client(G, "Ana", 1);
      await client(G, "Bia", 2);
      const third = await client(G, "Cris", 3);
      expect(await createIn()).toMatchObject({ ok: false, reason: "over_quota", quota: { remaining: 20, count: 3 } });
      await admin`delete from clients where id = ${third}`;
      expect((await createIn()).ok).toBe(true);
    });

    it("saldo que cai para 10 manda uma como promoção e a outra continua na fila", async () => {
      await client(G, "Ana", 1);
      await client(G, "Bia", 2);
      expect((await createIn()).ok).toBe(true);
      await spend(10);
      const p = port();
      const promos: string[] = [];
      p.sendPromo = async (_to, text) => (promos.push(text), { id: "promo-1" });
      expect(await withTenant(G, (tx) => send.sendDueBroadcasts(tx, G, p, MON_10H))).toMatchObject({ sent: 1 });
      expect(promos).toHaveLength(1);
      expect(p.sent).toHaveLength(0);
      const rows = await admin`select status from broadcast_recipients where tenant_id = ${G} order by position`;
      expect(rows.map((r) => r.status)).toEqual(["sent", "pending"]);
      expect((await admin`select status from broadcasts where tenant_id = ${G}`)[0].status).toBe("sending");
    });
  });

  it("um salão não enxerga a divulgação do outro (RLS)", async () => {
    await client(T, "Ana", 1);
    await create();
    const seen = await withTenant(T2, (tx) => tx.execute(sql`select count(*)::int as n from broadcasts`));
    expect(Number(seen[0].n)).toBe(0);
  });
});
