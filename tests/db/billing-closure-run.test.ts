// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { ClosureDeps } from "@/features/billing/closure-run";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const PERIOD_END = new Date("2026-12-07T03:00:00Z");
const NOW = new Date("2026-12-07T12:00:00Z");
const DAY = 24 * 3_600_000;

d("pós-cancelamento: entrada no só consulta (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let run: typeof import("@/features/billing/closure-run");
  let apply: typeof import("@/features/billing/apply");
  let db: ReturnType<typeof import("@/db/client").getDb>;
  let T: string;
  let U: string;
  let serviceId: string;
  let deps: ClosureDeps;

  const sub = async (
    tenant: string,
    status: string,
    o: { periodEnd?: Date | null; mp?: string | null } = {},
  ): Promise<string> => {
    const [{ id }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, current_period_end, mp_preapproval_id)
      values (${tenant}, 'individual', 'month', ${status}, 3990, ${o.periodEnd === undefined ? PERIOD_END : o.periodEnd}, ${o.mp ?? null})
      returning id`;
    return id;
  };
  const appt = async (tenant: string, phone: string | null, name: string, startsAt: Date, status = "confirmed") => {
    const [{ id: cid }] = await admin`insert into clients (tenant_id, name, phone_e164) values (${tenant}, ${name}, ${phone}) returning id`;
    await admin`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${tenant}, ${cid}, ${serviceId}, ${startsAt}, ${new Date(startsAt.getTime() + 3_600_000)}, 5000, ${status})`;
  };
  const tenant = async (id: string) => (await admin`select * from tenants where id = ${id}`)[0];

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    vi.stubEnv("BILLING_COURTESY_EMAILS", "cortesia@example.test");
    run = await import("@/features/billing/closure-run");
    apply = await import("@/features/billing/apply");
    db = (await import("@/db/client")).getDb();
    await admin`truncate tenants cascade`;
    await admin`delete from "user"`;
  });
  beforeEach(async () => {
    await admin`delete from appointments`;
    await admin`delete from clients`;
    await admin`delete from services`;
    await admin`delete from billing_courtesy_grants`;
    await admin`delete from billing_payments`;
    await admin`delete from billing_subscriptions`;
    await admin`delete from memberships`;
    await admin`delete from "user"`;
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio Lia') returning id`;
    [{ id: U }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    [{ id: serviceId }] = await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${T}, 'Unha', 60, 5000) returning id`;
    deps = {
      sendEmail: async () => true,
      purge: async () => undefined,
      pushTenant: async () => 0,
    };
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user"`;
    await admin.end();
  });

  it("assinatura cancelada com período vencido põe o estabelecimento em só consulta (+90 dias)", async () => {
    await sub(T, "canceled");
    const r = await run.runAccountClosure(deps, NOW);
    expect(r.enteredReadOnly).toBe(1);
    const t = await tenant(T);
    expect(t.read_only_since).toEqual(PERIOD_END);
    expect(t.purge_at).toEqual(new Date(PERIOD_END.getTime() + 90 * DAY));
    expect((await tenant(U)).read_only_since).toBeNull();
  });

  it("período ainda não acabou: nada muda e nada muda", async () => {
    await sub(T, "canceled", { periodEnd: new Date(NOW.getTime() + 3 * DAY) });
    await appt(T, "+5511999990001", "Ana Lima", new Date(NOW.getTime() + 2 * DAY));
    const r = await run.runAccountClosure(deps, NOW);
    expect(r.enteredReadOnly).toBe(0);
    expect((await tenant(T)).read_only_since).toBeNull();
  });

  it("assinatura vigente, cortesia ativa ou sem período: não entra", async () => {
    await sub(T, "canceled");
    await sub(T, "active", { mp: "pre-1" });
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);

    await admin`delete from billing_subscriptions`;
    await sub(T, "canceled");
    await admin`insert into billing_courtesy_grants (tenant_id, days, source, starts_at, ends_at)
      values (${T}, 14, 'admin', ${NOW}, ${new Date(NOW.getTime() + 14 * DAY)})`;
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);

    await admin`delete from billing_courtesy_grants`;
    await admin`delete from billing_subscriptions`;
    await sub(T, "canceled", { periodEnd: null });
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);
    expect((await tenant(T)).read_only_since).toBeNull();
  });

  it("cancelamento antigo não vale depois de uma reativação: só a assinatura mais recente conta", async () => {
    await sub(T, "canceled", { mp: "pre-old" }); // período de 07/12 já vencido
    await sub(T, "canceled", { mp: "pre-new", periodEnd: new Date(NOW.getTime() + 20 * DAY) }); // reativou e cancelou de novo
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);
    expect((await tenant(T)).read_only_since).toBeNull();
    // Chegando o fim do período novo, entra contado a partir dele (não do antigo)
    const later = new Date(NOW.getTime() + 21 * DAY);
    expect((await run.runAccountClosure(deps, later)).enteredReadOnly).toBe(1);
    expect((await tenant(T)).read_only_since).toEqual(new Date(NOW.getTime() + 20 * DAY));
  });

  it("cancelamento antigo marcado como encerrado (reinício da conta) e pendente/expirada novas não reentram", async () => {
    await sub(T, "expired", { mp: "pre-old" }); // o reinício vira a cancelada antiga em expired
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);
    await admin`delete from billing_subscriptions`;
    await sub(T, "canceled", { mp: "pre-old2" });
    await sub(T, "pending", { periodEnd: null }); // clicou em assinar de novo e ainda não pagou
    await sub(T, "expired", { periodEnd: null });
    // a mais recente "de verdade" ainda é a cancelada: entra (pendente/expirada não a escondem)
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(1);
  });

  it("conta de cortesia por e-mail nunca entra", async () => {
    await admin`insert into "user" (id, name, email) values ('u-c', 'Lia', 'Cortesia@Example.test')`;
    await admin`insert into memberships (user_id, tenant_id) values ('u-c', ${T})`;
    await sub(T, "canceled");
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);
    expect((await tenant(T)).read_only_since).toBeNull();
  });

  it("nenhuma mensagem sai para clientes: nem WhatsApp, nem e-mail", async () => {
    await sub(T, "canceled");
    await appt(T, "+5511999990001", "Ana Lima", new Date("2026-12-10T17:30:00Z"));
    await appt(T, "+5511999990002", "Bia", new Date("2026-12-11T12:00:00Z"), "pending_confirmation");
    const mails: unknown[] = [];
    deps.sendEmail = async (m) => {
      mails.push(m);
      return true;
    };
    expect(Object.keys(deps).sort()).toEqual(["purge", "pushTenant", "sendEmail"]); // sem canal de envio a cliente (push é do dono)
    const r1 = await run.runAccountClosure(deps, NOW);
    expect(r1).toEqual({ enteredReadOnly: 1, trialEnded: 0, trialWarned: 0, trialNoticed: 0, warned: 0, purged: 0, failed: 0 });
    const r2 = await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000));
    expect(r2).toEqual({ enteredReadOnly: 0, trialEnded: 0, trialWarned: 0, trialNoticed: 0, warned: 0, purged: 0, failed: 0 });
    expect(mails).toHaveLength(0);
  });

  it("reativar (preapproval authorized na linha nova) zera as colunas; o job seguinte não reentra", async () => {
    const old = await sub(T, "canceled", { mp: "pre-old" });
    await run.runAccountClosure(deps, NOW);
    expect((await tenant(T)).read_only_since).not.toBeNull();
    await admin`update tenants set purge_warned_at = ${NOW} where id = ${T}`;
    const [{ id: nid }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, replaces_id)
      values (${T}, 'individual', 'month', 'pending', 3990, ${old}) returning id`;
    const res = await apply.applyPreapproval(
      db,
      {
        id: "pre-new",
        status: "authorized",
        externalReference: nid,
        amountCents: 3990,
        currency: "BRL",
        interval: "month",
        nextPaymentAt: new Date("2027-01-07T12:00:00Z"),
      },
      NOW,
    );
    expect(res.applied).toBe("activated");
    const t = await tenant(T);
    expect(t.read_only_since).toBeNull();
    expect(t.purge_at).toBeNull();
    expect(t.purge_warned_at).toBeNull();
    expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + DAY))).enteredReadOnly).toBe(0);
  });

  describe("teste grátis: fim e avisos", () => {
    const TE_PAST = new Date("2026-12-07T02:59:59.999Z"); // venceu hoje cedo
    const setTrial = (id: string, end: Date) => admin`update tenants set trial_ends_at = ${end} where id = ${id}`;
    const owner = async (id: string, email: string, tenantId: string, role = "owner") => {
      await admin`insert into "user" (id, name, email) values (${id}, 'Lia', ${email})`;
      await admin`insert into memberships (user_id, tenant_id, role) values (${id}, ${tenantId}, ${role})`;
    };
    let mails: { to: string; subject: string; text: string }[];
    let pushes: { tenantId: string; tag: string }[];
    let pushed: number;
    beforeEach(async () => {
      mails = [];
      pushes = [];
      pushed = 1;
      deps.sendEmail = async (m) => {
        mails.push(m);
        return true;
      };
      deps.pushTenant = async (tenantId, msg) => {
        pushes.push({ tenantId, tag: msg.tag });
        return pushed;
      };
      await setTrial(U, new Date("2027-01-08T02:59:59.999Z")); // o outro estabelecimento segue em teste longe do fim
    });

    it("teste vencido sem assinatura: entra em só consulta a partir do fim do teste (+90 dias)", async () => {
      await setTrial(T, TE_PAST);
      const r = await run.runAccountClosure(deps, NOW);
      expect(r).toMatchObject({ trialEnded: 1, enteredReadOnly: 0, failed: 0 });
      const t = await tenant(T);
      expect(t.read_only_since).toEqual(TE_PAST);
      expect(t.purge_at).toEqual(new Date(TE_PAST.getTime() + 90 * DAY));
      expect((await tenant(U)).read_only_since).toBeNull();
      expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000))).trialEnded).toBe(0);
    });

    it("quem assinou durante o teste não vai para só consulta quando ele vence", async () => {
      await setTrial(T, TE_PAST);
      await sub(T, "active", { mp: "pre-1" });
      expect((await run.runAccountClosure(deps, NOW)).trialEnded).toBe(0);
      expect((await tenant(T)).read_only_since).toBeNull();
    });

    it("assinatura pending recente protege; pending de 30 h não", async () => {
      await setTrial(T, TE_PAST);
      await sub(T, "pending", { periodEnd: null });
      expect((await run.runAccountClosure(deps, NOW)).trialEnded).toBe(0);
      await admin`update billing_subscriptions set created_at = ${new Date(NOW.getTime() - 30 * 3_600_000)}`;
      expect((await run.runAccountClosure(deps, NOW)).trialEnded).toBe(1);
      expect((await tenant(T)).read_only_since).toEqual(TE_PAST);
    });

    it("cortesia por e-mail nunca entra em só consulta nem recebe aviso", async () => {
      await owner("u-c", "Cortesia@Example.test", T);
      await setTrial(T, TE_PAST);
      expect((await run.runAccountClosure(deps, NOW)).trialEnded).toBe(0);
      expect((await tenant(T)).read_only_since).toBeNull();
      await setTrial(T, new Date(NOW.getTime() + 2 * DAY));
      expect((await run.runAccountClosure(deps, NOW)).trialWarned).toBe(0);
      expect(pushes).toHaveLength(0);
      expect(mails).toHaveLength(0);
    });

    it("faltando 2 dias: um push e um e-mail só ao dono, marca trial_warned_at e não repete", async () => {
      await owner("u-1", "dona@example.test", T);
      await owner("u-2", "equipe@example.test", T, "professional");
      await setTrial(T, new Date(NOW.getTime() + 2 * DAY));
      const r1 = await run.runAccountClosure(deps, NOW);
      expect(r1).toMatchObject({ trialWarned: 1, failed: 0 });
      expect(pushes).toEqual([{ tenantId: T, tag: "teste-3-dias" }]);
      expect(mails.map((m) => m.to)).toEqual(["dona@example.test"]);
      expect(mails[0].subject).toBe("Seu teste grátis na Bubbly acaba em 3 dias");
      expect(mails[0].text).toMatch(/Assinar: \S+\/assinar\n/);
      expect(mails[0].text).not.toContain("/ajustes/plano");
      const t = await tenant(T);
      expect(t.trial_warned_at).toEqual(NOW);
      expect(t.trial_last_day_at).toBeNull();
      expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000))).trialWarned).toBe(0);
      expect(pushes).toHaveLength(1);
    });

    it("primeira rodada já no último dia: manda só o do último dia, marca os dois e não repete", async () => {
      await owner("u-1", "dona@example.test", T);
      await setTrial(T, new Date(NOW.getTime() + 10 * 3_600_000)); // mesmo dia em São Paulo
      const r = await run.runAccountClosure(deps, NOW);
      expect(r.trialWarned).toBe(1);
      expect(pushes).toEqual([{ tenantId: T, tag: "teste-ultimo-dia" }]);
      expect(mails.map((m) => m.subject)).toEqual(["Seu teste grátis na Bubbly acaba hoje"]);
      const t = await tenant(T);
      expect(t.trial_warned_at).toEqual(NOW);
      expect(t.trial_last_day_at).toEqual(NOW);
      expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000))).trialWarned).toBe(0);
      expect(pushes).toHaveLength(1);
    });

    it("push e e-mail falham: libera as reservas e conta a falha; depois tenta de novo", async () => {
      await owner("u-1", "dona@example.test", T);
      await setTrial(T, new Date(NOW.getTime() + 2 * DAY));
      pushed = 0;
      deps.sendEmail = async () => false;
      const r1 = await run.runAccountClosure(deps, NOW);
      expect(r1).toMatchObject({ trialWarned: 0, failed: 1 });
      expect((await tenant(T)).trial_warned_at).toBeNull();
      // último dia com falha: as duas marcas voltam a null
      await setTrial(T, new Date(NOW.getTime() + 10 * 3_600_000));
      const r2 = await run.runAccountClosure(deps, NOW);
      expect(r2).toMatchObject({ trialWarned: 0, failed: 1 });
      const t = await tenant(T);
      expect(t.trial_warned_at).toBeNull();
      expect(t.trial_last_day_at).toBeNull();
      pushed = 1;
      expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000))).trialWarned).toBe(1);
    });

    it("véspera do fim, de dia: avisa pelo WhatsApp da Bubbly; de madrugada ou no último dia, não", async () => {
      const noticed: { tenantId: string; key: string }[] = [];
      deps.notifyTrialEve = async (tenantId, key) => {
        noticed.push({ tenantId, key });
        return "enviado";
      };
      await owner("u-1", "dona@example.test", T);
      await setTrial(T, new Date("2026-12-09T02:59:59.999Z")); // 08/12 em São Paulo
      expect((await run.runAccountClosure(deps, new Date("2026-12-07T06:00:00Z"))).trialNoticed).toBe(0);
      const r = await run.runAccountClosure(deps, NOW);
      expect(r).toMatchObject({ trialNoticed: 1, failed: 0 });
      expect(noticed).toEqual([{ tenantId: T, key: "2026-12-08" }]);
      expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + DAY))).trialNoticed).toBe(0);
      expect(noticed).toHaveLength(1);
    });

    it("falha no aviso do WhatsApp conta como falha e não atrapalha push e e-mail", async () => {
      deps.notifyTrialEve = async () => {
        throw new Error("503");
      };
      await owner("u-1", "dona@example.test", T);
      await setTrial(T, new Date("2026-12-09T02:59:59.999Z"));
      expect(await run.runAccountClosure(deps, NOW)).toMatchObject({ trialWarned: 1, trialNoticed: 0, failed: 1 });
    });

    it("teste ativo com assinatura active: nenhum aviso; teste longe do fim também não", async () => {
      await owner("u-1", "dona@example.test", T);
      await setTrial(T, new Date(NOW.getTime() + 2 * DAY));
      await sub(T, "active", { mp: "pre-1" });
      const r = await run.runAccountClosure(deps, NOW);
      expect(r).toMatchObject({ trialWarned: 0, trialEnded: 0, failed: 0 });
      expect(pushes).toHaveLength(0);
      expect(mails).toHaveLength(0);
    });
  });

  describe("aviso de 7 dias e limpeza", () => {
    const readOnly = (id: string, purgeAt: Date) =>
      admin`update tenants set read_only_since = ${new Date(purgeAt.getTime() - 90 * DAY)}, purge_at = ${purgeAt}, purge_warned_at = null, closed_at = null where id = ${id}`;
    const owner = async (id: string, email: string, tenantId: string, role = "owner") => {
      await admin`insert into "user" (id, name, email) values (${id}, 'Lia', ${email})`;
      await admin`insert into memberships (user_id, tenant_id, role) values (${id}, ${tenantId}, ${role})`;
    };
    let mails: { to: string; subject: string; text: string }[];
    beforeEach(() => {
      mails = [];
      deps.sendEmail = async (m) => {
        mails.push(m);
        return true;
      };
    });

    it("a partir de 7 dias antes: um e-mail só ao dono, grava purge_warned_at e não reenvia", async () => {
      await owner("u-1", "dona@example.test", T);
      await owner("u-2", "equipe@example.test", T, "professional");
      await appt(T, "+5511999990001", "Ana Lima", new Date(NOW.getTime() + 2 * DAY));
      await readOnly(T, new Date(NOW.getTime() + 6 * DAY));
      const r1 = await run.runAccountClosure(deps, NOW);
      expect(r1).toMatchObject({ warned: 1, purged: 0, failed: 0 });
      expect(mails.map((m) => m.to)).toEqual(["dona@example.test"]);
      expect(mails[0].subject).toBe("Seus dados na Bubbly serão apagados em 7 dias");
      // Reativar se paga em /assinar; exportar continua em Ajustes > Plano
      expect(mails[0].text).toMatch(/Reativar: \S+\/assinar\n/);
      expect(mails[0].text).toMatch(/Exportar meus dados: \S+\/ajustes\/plano\n/);
      expect((await tenant(T)).purge_warned_at).toEqual(NOW);
      const r2 = await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000));
      expect(r2.warned).toBe(0);
      expect(mails).toHaveLength(1);
    });

    it("antes da janela de 7 dias, ou com a conta reativada, não avisa", async () => {
      await owner("u-1", "dona@example.test", T);
      await readOnly(T, new Date(NOW.getTime() + 10 * DAY));
      expect((await run.runAccountClosure(deps, NOW)).warned).toBe(0);
      await readOnly(T, new Date(NOW.getTime() + 5 * DAY));
      await admin`update tenants set read_only_since = null, purge_at = null where id = ${T}`; // reativou
      expect((await run.runAccountClosure(deps, NOW)).warned).toBe(0);
      expect(mails).toHaveLength(0);
    });

    it("e-mail que não sai libera nova tentativa e não impede o aviso de outro estabelecimento", async () => {
      await owner("u-1", "dona@example.test", T);
      await owner("u-3", "outra@example.test", U);
      await readOnly(T, new Date(NOW.getTime() + 6 * DAY));
      await readOnly(U, new Date(NOW.getTime() + 6 * DAY));
      deps.sendEmail = async (m) => {
        if (m.to.startsWith("dona")) return false;
        mails.push(m);
        return true;
      };
      const r1 = await run.runAccountClosure(deps, NOW);
      expect(r1).toMatchObject({ warned: 1, failed: 1 });
      expect((await tenant(T)).purge_warned_at).toBeNull();
      expect((await tenant(U)).purge_warned_at).not.toBeNull();
      deps.sendEmail = async (m) => {
        mails.push(m);
        return true;
      };
      expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000))).warned).toBe(1);
      expect(mails.map((m) => m.to)).toEqual(["outra@example.test", "dona@example.test"]);
    });

    it("depois dos 90 dias: chama a limpeza do estabelecimento vencido, só dele", async () => {
      const purged: string[] = [];
      deps.purge = async (id) => void purged.push(id);
      await readOnly(T, new Date(NOW.getTime() - DAY));
      await readOnly(U, new Date(NOW.getTime() + 30 * DAY));
      const r = await run.runAccountClosure(deps, NOW);
      expect(r).toMatchObject({ purged: 1, failed: 0 });
      expect(purged).toEqual([T]);
    });

    it("reativado (colunas zeradas) não é limpo; já encerrado não repete", async () => {
      const purged: string[] = [];
      deps.purge = async (id) => void purged.push(id);
      await readOnly(T, new Date(NOW.getTime() - DAY));
      await admin`update tenants set read_only_since = null, purge_at = null, purge_warned_at = null where id = ${T}`;
      await readOnly(U, new Date(NOW.getTime() - DAY));
      await admin`update tenants set closed_at = ${NOW} where id = ${U}`;
      expect((await run.runAccountClosure(deps, NOW)).purged).toBe(0);
      expect(purged).toEqual([]);
    });

    it("falha na limpeza de um não impede a do outro", async () => {
      const purged: string[] = [];
      deps.purge = async (id) => {
        if (id === T) throw new Error("falhou");
        purged.push(id);
      };
      await readOnly(T, new Date(NOW.getTime() - DAY));
      await readOnly(U, new Date(NOW.getTime() - DAY));
      const r = await run.runAccountClosure(deps, NOW);
      expect(r).toMatchObject({ purged: 1, failed: 1 });
      expect(purged).toEqual([U]);
    });

    it("com a limpeza real: apaga os dados do vencido, encerra a conta e deixa o outro intacto", async () => {
      const purgeMod = await import("@/features/billing/purge");
      deps.purge = (id) => purgeMod.purgeTenantData(id, { revokeGoogle: async () => undefined, disconnect: async () => undefined }, NOW);
      await appt(T, "+5511999990001", "Ana Lima", new Date(NOW.getTime() + 2 * DAY));
      await admin`insert into clients (tenant_id, name) values (${U}, 'Bia')`;
      await readOnly(T, new Date(NOW.getTime() - DAY));
      const r = await run.runAccountClosure(deps, NOW);
      expect(r.purged).toBe(1);
      expect((await tenant(T)).closed_at).toEqual(NOW);
      expect((await admin`select count(*)::int as n from clients where tenant_id = ${T}`)[0].n).toBe(0);
      expect((await admin`select count(*)::int as n from clients where tenant_id = ${U}`)[0].n).toBe(1);
      expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000))).purged).toBe(0);
    });
  });
});
