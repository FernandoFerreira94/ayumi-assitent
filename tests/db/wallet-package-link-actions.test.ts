// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (_to: string, text: string) => {
      sent.push(text);
      return { id: `pk${sent.length}` };
    },
  }),
}));
const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, userId: null, role: "owner" as const, professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("actions de venda de pacote por link (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, tpl: string;
  let actions: typeof import("@/features/wallet/actions");
  let dates: typeof import("@/lib/dates");
  let money: typeof import("@/lib/money");

  // Primeiro dia (a partir de +10) com o weekday pedido (0 = domingo); expediente padrão: seg–sáb 9h–18h
  const nextWeekday = (wd: number) => {
    for (let n = 10; ; n++) {
      const date = dates.addDays(dates.todayStr(), n);
      if (new Date(`${date}T12:00:00Z`).getUTCDay() === wd) return date;
    }
  };
  const pkgs = () =>
    admin`select id, awaiting_cents, link_at, link_sent_at, cancelled_at from client_packages where tenant_id = ${T} order by created_at`;
  const sell = (over: Record<string, unknown> = {}) =>
    actions.sellPackageAction({ clientId: C, templateId: tpl, method: "link", chargeCents: 22550, ...over } as never);

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    actions = await import("@/features/wallet/actions");
    dates = await import("@/lib/dates");
    money = await import("@/lib/money");
    admin = postgres(url!, { max: 1 });
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });
  beforeEach(async () => {
    sent.length = 0;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance) values ('Studio Pacote','mercadopago','pk') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,public_key,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r','TEST-pk',false,${new Date(Date.now() + 100 * 86_400_000)})`;
    session.tenantId = T;
    const pk = await import("@/features/wallet/packages");
    const { withTenant } = await import("@/db/client");
    tpl = (await withTenant(T, (tx) =>
      pk.createTemplate(tx, T, {
        kind: "pay_x",
        name: "Pague 3 leve 4",
        serviceIds: [S],
        sessionsPaid: 3,
        sessionsTotal: 4,
        priceCents: 0,
        startsOn: null,
        endsOn: null,
        maxClients: null,
      }),
    ))!;
  });

  it("link agora: vende, manda 1 mensagem e deixa aguardando", async () => {
    const r = await sell();
    expect(r).toMatchObject({ ok: true, data: { link: "sent" } });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("R$");
    const [p] = await pkgs();
    expect(p).toMatchObject({ awaiting_cents: 22550, link_at: null });
    expect(p!.link_sent_at).not.toBeNull();
  });

  it("link agendado dentro do expediente: grava link_at e não manda nada", async () => {
    const date = nextWeekday(3);
    const r = await sell({ linkDate: date, linkTime: "10:00" });
    expect(r).toMatchObject({ ok: true, data: { link: "scheduled" } });
    expect(sent).toHaveLength(0);
    const [p] = await pkgs();
    expect(new Date(p!.link_at).toISOString()).toBe(dates.toInstant(date, "10:00").toISOString());
  });

  it("horário fora do expediente: erro e nenhum pacote criado", async () => {
    const r = await sell({ linkDate: nextWeekday(0), linkTime: "10:00" });
    expect(r).toMatchObject({ ok: false, code: "PACKAGE_LINK_CLOSED" });
    const { messageFor } = await import("@/lib/errors");
    expect(messageFor("PACKAGE_LINK_CLOSED")).toBe("Esse horário está fora do expediente do salão.");
    expect(await pkgs()).toHaveLength(0);
  });

  it("horário a menos de 15 min: PACKAGE_LINK_TOO_SOON e nenhum pacote criado", async () => {
    // quarta 10:00 em São Paulo (expediente aberto), com só o relógio falso
    const wed = nextWeekday(3);
    vi.useFakeTimers({ toFake: ["Date"], now: dates.toInstant(wed, "10:00") });
    try {
      expect(await sell({ linkDate: wed, linkTime: "10:10" })).toMatchObject({ ok: false, code: "PACKAGE_LINK_TOO_SOON" });
      expect(await sell({ linkDate: wed, linkTime: "09:30" })).toMatchObject({ ok: false, code: "PACKAGE_LINK_TOO_SOON" });
    } finally {
      vi.useRealTimers();
    }
    expect(await pkgs()).toHaveLength(0);
    const { messageFor } = await import("@/lib/errors");
    expect(messageFor("PACKAGE_LINK_TOO_SOON")).toBe("Escolha um horário daqui a pelo menos 15 minutos.");
  });

  it("só a data ou só a hora: VALIDATION e nenhum pacote criado", async () => {
    expect(await sell({ linkDate: nextWeekday(3) })).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await sell({ linkTime: "10:00" })).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await pkgs()).toHaveLength(0);
  });

  it("link com data sem Mercado Pago ou sem telefone: recusa sem criar pacote", async () => {
    const when = { linkDate: nextWeekday(3), linkTime: "10:00" };
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    expect(await sell(when)).toMatchObject({ ok: false, code: "PAY_LINK_OFF" });
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${T}`;
    await admin`update clients set phone_e164 = null where id = ${C}`;
    expect(await sell(when)).toMatchObject({ ok: false, code: "NO_PHONE" });
    expect(await pkgs()).toHaveLength(0);
  });

  it("envio que falha mantém a venda e devolve send_failed; Reenviar explica o erro", async () => {
    await admin`update tenants set whatsapp_instance = null where id = ${T}`;
    const r = await sell();
    expect(r).toMatchObject({ ok: true, data: { link: "send_failed" } });
    const [p] = await pkgs();
    expect(p).toMatchObject({ awaiting_cents: 22550, cancelled_at: null });
    expect(await actions.resendPackageLinkAction(p!.id)).toMatchObject({ ok: false, code: "PACKAGE_LINK_NOT_SENT" });
    const { messageFor } = await import("@/lib/errors");
    expect(messageFor("PACKAGE_LINK_NOT_SENT")).toContain("Reenviar link");
  });

  it("outro salão não cancela nem manda link do pacote alheio", async () => {
    await sell({ linkDate: nextWeekday(3), linkTime: "10:00" });
    const [{ id }] = await pkgs();
    const [{ id: T2 }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance) values ('Outro Studio','mercadopago','pk2') returning id`;
    session.tenantId = T2;
    expect(await actions.cancelPackageSaleAction(id)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await actions.sendPackageLinkNowAction(id)).toMatchObject({ ok: false });
    expect(await actions.resendPackageLinkAction(id)).toMatchObject({ ok: false });
    expect(await actions.setPackageLinkAtAction(id, nextWeekday(4), "11:00")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    session.tenantId = T;
    expect(sent).toHaveLength(0);
    expect((await pkgs())[0]).toMatchObject({ cancelled_at: null, awaiting_cents: 22550 });
  });

  it("cancelar id inexistente: NOT_FOUND", async () => {
    expect(await actions.cancelPackageSaleAction("00000000-0000-4000-8000-000000000000")).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
  });

  it("valor zero, ausente ou fracionado é recusado", async () => {
    for (const chargeCents of [0, undefined, -5, 10.5]) {
      expect(await sell({ chargeCents })).toMatchObject({ ok: false, code: "VALIDATION" });
    }
    expect(await pkgs()).toHaveLength(0);
  });

  it("link sem telefone ou sem Mercado Pago: recusa sem criar pacote", async () => {
    await admin`update clients set phone_e164 = null where id = ${C}`;
    expect(await sell()).toMatchObject({ ok: false, code: "NO_PHONE" });
    await admin`update clients set phone_e164 = '+5511977771111' where id = ${C}`;
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    expect(await sell()).toMatchObject({ ok: false, code: "PAY_LINK_OFF" });
    expect(await pkgs()).toHaveLength(0);
  });

  it("venda de balcão não muda: paga na hora, sem pendência", async () => {
    const r = await actions.sellPackageAction({ clientId: C, templateId: tpl, method: "pix" });
    expect(r.ok).toBe(true);
    const [p] = await pkgs();
    expect(p!.awaiting_cents).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("setPackageLinkAtAction muda o dia enquanto agendado; sendPackageLinkNowAction manda e limpa", async () => {
    await sell({ linkDate: nextWeekday(3), linkTime: "10:00" });
    const [{ id }] = await pkgs();
    const other = nextWeekday(4);
    expect(await actions.setPackageLinkAtAction(id, other, "11:00")).toMatchObject({ ok: true });
    expect(new Date((await pkgs())[0]!.link_at).toISOString()).toBe(dates.toInstant(other, "11:00").toISOString());
    expect(await actions.setPackageLinkAtAction(id, nextWeekday(0), "11:00")).toMatchObject({
      ok: false,
      code: "PACKAGE_LINK_CLOSED",
    });
    expect(await actions.sendPackageLinkNowAction(id)).toMatchObject({ ok: true });
    expect(sent).toHaveLength(1);
    expect((await pkgs())[0]!.link_at).toBeNull();
    // saiu: não há mais o que reagendar
    expect(await actions.setPackageLinkAtAction(id, other, "11:00")).toMatchObject({
      ok: false,
      code: "MESSAGE_JUST_SENT",
    });
  });

  it("cancelar venda pendente funciona; pacote pago volta PACKAGE_ALREADY_PAID", async () => {
    await sell({ linkDate: nextWeekday(3), linkTime: "10:00" });
    const [{ id }] = await pkgs();
    expect(await actions.cancelPackageSaleAction(id)).toMatchObject({ ok: true });
    expect((await pkgs())[0]!.cancelled_at).not.toBeNull();
    expect(await actions.sendPackageLinkNowAction(id)).toMatchObject({ ok: false, code: "PACKAGE_NOT_PENDING" });

    await actions.sellPackageAction({ clientId: C, templateId: tpl, method: "pix" });
    const paid = (await pkgs()).find((p) => p.awaiting_cents === null)!;
    expect(await actions.cancelPackageSaleAction(paid.id)).toMatchObject({ ok: false, code: "PACKAGE_ALREADY_PAID" });
    const { messageFor } = await import("@/lib/errors");
    expect(messageFor("PACKAGE_ALREADY_PAID")).toBe("Esse pacote já foi pago.");
  });

  it("reenviar link manda de novo o pacote que aguarda", async () => {
    await sell();
    sent.length = 0;
    await admin`update client_packages set link_sent_at = now() - interval '5 minutes' where tenant_id = ${T}`;
    const [{ id }] = await pkgs();
    expect(await actions.resendPackageLinkAction(id)).toMatchObject({ ok: true });
    expect(sent).toHaveLength(1);
  });

  it("packageLinkShortcutsAction devolve o atalho de amanhã", async () => {
    const r = await actions.packageLinkShortcutsAction(C);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data[0]).toMatchObject({ key: "tomorrow" });
  });

  it("parseMoney: '225,5' vira 22550 centavos; zero e vazio não são valor positivo", () => {
    expect(money.parseMoney("225,5")).toBe(22550);
    expect(money.parseMoney("0")).toBe(0);
    expect(money.parseMoney("0,00")).toBe(0);
    expect(money.parseMoney("")).toBeNull();
  });
});
