// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Editar agendamento: duração, valores e observação (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, svc2: string, cli: string, cli2: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let editDetails: typeof import("@/features/appointments/core").editDetails;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ editDetails } = await import("@/features/appointments/core"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio E') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,6000) returning id`;
    [{ id: svc2 }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Hidratação',30,4000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977770001') returning id`;
    [{ id: cli2 }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511977770002') returning id`;
  });
  afterAll(async () => admin.end());

  const insert = async (start: string, status = "confirmed") => {
    const end = new Date(new Date(start).getTime() + 3600_000).toISOString();
    const [{ id }] = await admin`
      insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,reminder_sent_at,
        discount_kind,discount_value,discount_cents,extra_cents)
      values (${T},${cli},${svc},${start},${end},10100,${status},now(),'pct',15,900,5000) returning id`;
    return id as string;
  };
  const edit = (
    id: string,
    input: Partial<Parameters<typeof editDetails>[3]> = {},
    notice?: Parameters<typeof editDetails>[4],
    opts?: Parameters<typeof editDetails>[5],
  ) =>
    withTenant(T, (tx) =>
      editDetails(
        tx,
        T,
        id,
        {
          durationMin: 60,
          discount: { kind: "pct", value: 15 },
          extra: { cents: 5000, label: null },
          notes: null,
          ...input,
        },
        notice,
        opts,
      ),
    );

  it("muda valores e observação sem mexer em início, status nem lembrete", async () => {
    const id = await insert("2030-02-10T12:00:00Z");
    const res = await edit(id, { discount: { kind: "brl", value: 1000 }, extra: { cents: 2000, label: "Francesinha" }, notes: "Trouxe o esmalte" });
    expect(res).toMatchObject({ ok: true, data: { endsMoved: false, priceCents: 7000 } });
    const [row] = await admin`select price_cents, discount_kind, discount_value, discount_cents, extra_cents, extra_label,
      notes, status, reminder_sent_at, starts_at from appointments where id = ${id}`;
    expect(row).toMatchObject({
      price_cents: 7000,
      discount_kind: "brl",
      discount_value: 1000,
      discount_cents: 1000,
      extra_cents: 2000,
      extra_label: "Francesinha",
      notes: "Trouxe o esmalte",
      status: "confirmed",
    });
    expect(row.reminder_sent_at).not.toBeNull();
    expect(new Date(row.starts_at).toISOString()).toBe("2030-02-10T12:00:00.000Z");
  });

  it("duração muda só o término e recusa em cima do próximo atendimento", async () => {
    const id = await insert("2030-02-11T12:00:00Z");
    await insert("2030-02-11T14:00:00Z");
    expect(await edit(id, { durationMin: 90 })).toMatchObject({ ok: true, data: { endsMoved: true } });
    const [row] = await admin`select ends_at from appointments where id = ${id}`;
    expect(new Date(row.ends_at).toISOString()).toBe("2030-02-11T13:30:00.000Z");
    expect(await edit(id, { durationMin: 180 })).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  it("concluído: o adicional novo entra no caixa; cancelado não edita", async () => {
    const done = await insert("2030-02-12T12:00:00Z", "done");
    // A baixa de concluir já está no extrato
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,reason)
      values (${T},${cli},${done},'payment',10100,'Recebido ao concluir')`;
    expect(await edit(done, { notes: "ok" })).toMatchObject({ ok: true, data: { raised: null } });
    // + R$ 20 no adicional (50 → 70): R$ 20 entram como recebido ao concluir
    expect(await edit(done, { extra: { cents: 7000, label: "Hidratação" } })).toMatchObject({
      ok: true,
      data: { priceCents: 12100, raised: { effect: "receive", cents: 2000 } },
    });
    const moves = await admin`select amount_cents, reason from client_ledger where appointment_id = ${done} order by amount_cents`;
    expect(moves).toEqual([
      { amount_cents: 2000, reason: "Recebido ao concluir" },
      { amount_cents: 10100, reason: "Recebido ao concluir" },
    ]);
    const cancelled = await insert("2030-02-12T15:00:00Z", "cancelled");
    expect(await edit(cancelled, { notes: "x" })).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
  });

  it("pago: subir tira o Pago e a diferença fica a receber; sinal pedido que vira o total some", async () => {
    const paid = await insert("2030-02-13T12:00:00Z");
    await admin`update appointments set paid_at = now(), payment_method = 'pix' where id = ${paid}`;
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method)
      values (${T},${cli},${paid},'payment',10100,'pix')`;
    expect(await edit(paid, { extra: { cents: 8000, label: null } })).toMatchObject({
      ok: true,
      data: { priceCents: 13100, raised: { effect: "unmark", cents: 3000 } },
    });
    const [p2] = await admin`select paid_at, payment_method, price_cents from appointments where id = ${paid}`;
    expect(p2).toEqual({ paid_at: null, payment_method: null, price_cents: 13100 });
    const asked = await insert("2030-02-13T15:00:00Z");
    await admin`update appointments set deposit_requested_cents = 3000 where id = ${asked}`;
    // 60 − 9 = 51; sem adicional e com 100% de desconto fica 0 ≤ 30: o pedido de sinal sai
    expect(await edit(asked, { discount: { kind: "pct", value: 100 }, extra: null })).toMatchObject({ ok: true });
    const [row] = await admin`select deposit_requested_cents, price_cents from appointments where id = ${asked}`;
    expect(row).toEqual({ deposit_requested_cents: null, price_cents: 0 });
  });

  it("pedido total acompanha o novo total; pedido parcial continua o mesmo", async () => {
    const total = await insert("2030-02-13T18:00:00Z");
    await admin`update appointments set deposit_requested_cents = 10100 where id = ${total}`;
    // + R$ 20 no adicional (50 → 70): total 10100 → 12100 e o pedido continua sendo o total
    expect(await edit(total, { extra: { cents: 7000, label: null } })).toMatchObject({ ok: true, data: { priceCents: 12100 } });
    expect((await admin`select deposit_requested_cents, price_cents from appointments where id = ${total}`)[0]).toEqual({
      deposit_requested_cents: 12100,
      price_cents: 12100,
    });
    const part = await insert("2030-02-13T20:00:00Z");
    await admin`update appointments set deposit_requested_cents = 3000 where id = ${part}`;
    expect(await edit(part, { extra: { cents: 7000, label: null } })).toMatchObject({ ok: true });
    expect((await admin`select deposit_requested_cents from appointments where id = ${part}`)[0]).toEqual({
      deposit_requested_cents: 3000,
    });
  });

  it("pedido total já pago (pelo link) não acompanha o aumento: não volta a pendente", async () => {
    const id = await insert("2030-02-13T21:00:00Z");
    await admin`update appointments set deposit_requested_cents = 10100, paid_at = now(), payment_method = 'pix' where id = ${id}`;
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method)
      values (${T},${cli},${id},'payment',10100,'pix')`;
    expect(await edit(id, { extra: { cents: 7000, label: null } })).toMatchObject({ ok: true, data: { priceCents: 12100 } });
    const [row] = await admin`select deposit_requested_cents, price_cents from appointments where id = ${id}`;
    expect(row).toEqual({ deposit_requested_cents: 10100, price_cents: 12100 });
    // pago parcial (menos que o pedido) ainda acompanha
    const part = await insert("2030-02-13T22:00:00Z");
    await admin`update appointments set deposit_requested_cents = 10100 where id = ${part}`;
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method)
      values (${T},${cli},${part},'payment',4000,'pix')`;
    await edit(part, { extra: { cents: 7000, label: null } });
    expect((await admin`select deposit_requested_cents from appointments where id = ${part}`)[0]).toEqual({
      deposit_requested_cents: 12100,
    });
  });

  it("com sessão de pacote, o pedido é total quando igual ao que a cliente deve e acompanha o novo valor", async () => {
    const id = await insert("2030-02-13T23:00:00Z");
    // preço 10100 com 3100 cobertos pela sessão: deve 7000; pedido de 7000 = pagamento total
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,sessions)
      values (${T},${cli},${id},'session_reserve',3100,1)`;
    await admin`update appointments set deposit_requested_cents = 7000 where id = ${id}`;
    await edit(id, { extra: { cents: 7000, label: null } });
    expect((await admin`select deposit_requested_cents, price_cents from appointments where id = ${id}`)[0]).toEqual({
      deposit_requested_cents: 9000,
      price_cents: 12100,
    });
  });

  it("troca os serviços: preço do catálogo, desconto refeito, adicional mantido e lista nova", async () => {
    const id = await insert("2030-02-14T12:00:00Z");
    await admin`insert into appointment_services (appointment_id,tenant_id,service_id,position,price_cents,duration_min)
      values (${id},${T},${svc},0,6000,60)`;
    // Esmaltação 60 + Hidratação 40 = 100; −15% = 85; + 50 de adicional = 135
    const res = await edit(id, { serviceIds: [svc, svc2], durationMin: 90 });
    expect(res).toMatchObject({ ok: true, data: { servicesChanged: true, priceCents: 13500 } });
    const parts = await admin`select service_id from appointment_services where appointment_id = ${id} order by position`;
    expect(parts.map((r) => r.service_id)).toEqual([svc, svc2]);
    const [row] = await admin`select service_id, price_cents, discount_cents, promotion_id from appointments where id = ${id}`;
    expect(row).toMatchObject({ service_id: svc, price_cents: 13500, discount_cents: 1500, promotion_id: null });
  });

  it("troca a cliente: zera o estado das mensagens, sem aviso pendente; o que a antiga pagou vira crédito dela", async () => {
    const id = await insert("2030-02-15T12:00:00Z");
    await admin`update appointments set reply_at = now(), reschedule_notice_at = now() where id = ${id}`;
    expect(await edit(id, { clientId: cli2 })).toMatchObject({ ok: true, data: { clientChanged: true } });
    const [row] = await admin`select client_id, status, reminder_sent_at, reply_at, reschedule_notice_at from appointments where id = ${id}`;
    expect(row).toMatchObject({ client_id: cli2, status: "pending_confirmation", reminder_sent_at: null, reply_at: null, reschedule_notice_at: null });

    const paid = await insert("2030-02-15T15:00:00Z");
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, method)
      values (${T},${cli},${paid},'payment',3000,'pix')`;
    await admin`update appointments set paid_at = now(), payment_method = 'pix' where id = ${paid}`;
    expect(await edit(paid, { clientId: cli2 })).toMatchObject({
      ok: true,
      data: { clientChanged: true, raised: null, credited: { cents: 3000, clientId: cli, refunded: false } },
    });
    const [p] = await admin`select client_id, paid_at, payment_method from appointments where id = ${paid}`;
    expect(p).toEqual({ client_id: cli2, paid_at: null, payment_method: null });
    const [m] = await admin`select client_id, kind, amount_cents, reason from client_ledger
      where appointment_id = ${paid} and kind = 'credit_in'`;
    expect(m).toEqual({ client_id: cli, kind: "credit_in", amount_cents: 3000, reason: "Trocou o cliente do horário" });

    const done = await insert("2030-02-15T18:00:00Z", "done");
    expect(await edit(done, { clientId: cli2 })).toMatchObject({ ok: false, code: "CLIENT_LOCKED_DONE" });
  });

  it("baixar o valor de um pago: a diferença vira crédito (ou já sai devolvida); sinal acima do total fecha o pago", async () => {
    const balance = async (c: string) => {
      const [r] = await admin`select coalesce(sum(case when kind = 'credit_in' then amount_cents
        when kind in ('credit_use','expire') then -amount_cents
        when kind = 'refund' and appointment_id is null then -amount_cents else 0 end), 0)::int as b
        from client_ledger where client_id = ${c}`;
      return r.b as number;
    };
    const before = await balance(cli);
    const paid = await insert("2030-03-20T12:00:00Z");
    await admin`update appointments set paid_at = now(), payment_method = 'pix' where id = ${paid}`;
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method)
      values (${T},${cli},${paid},'payment',10100,'pix')`;
    // sem adicional: 101 → 51; R$ 50 viram crédito e continua pago
    expect(await edit(paid, { extra: null })).toMatchObject({
      ok: true,
      data: { priceCents: 5100, raised: null, credited: { cents: 5000, clientId: cli, refunded: false } },
    });
    const [p] = await admin`select paid_at, payment_method from appointments where id = ${paid}`;
    expect(p.paid_at).not.toBeNull();
    expect(p.payment_method).toBe("pix");
    expect(await balance(cli)).toBe(before + 5000);

    // "Devolver agora": crédito entra e sai na mesma hora
    const done = await insert("2030-03-20T15:00:00Z", "done");
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,reason)
      values (${T},${cli},${done},'payment',10100,'Recebido ao concluir')`;
    expect(await edit(done, { extra: null }, undefined, { refundNow: true })).toMatchObject({
      ok: true,
      data: { credited: { cents: 5000, refunded: true } },
    });
    expect(await balance(cli)).toBe(before + 5000);
    const [r] = await admin`select count(*)::int as n from client_ledger where client_id = ${cli} and kind = 'refund'`;
    expect(r.n).toBe(1);

    // só o sinal de R$ 30 e o total caiu para R$ 20: R$ 10 viram crédito e o atendimento fica pago
    const dep = await insert("2030-03-20T18:00:00Z");
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method)
      values (${T},${cli},${dep},'payment',3000,'pix')`;
    expect(await edit(dep, { discount: null, extra: null, serviceIds: [svc2] })).toMatchObject({
      ok: true,
      data: { priceCents: 4000, credited: null },
    });
    expect(await edit(dep, { discount: { kind: "brl", value: 2000 }, extra: null })).toMatchObject({
      ok: true,
      data: { priceCents: 2000, credited: { cents: 1000 } },
    });
    const [d] = await admin`select paid_at from appointments where id = ${dep}`;
    expect(d.paid_at).not.toBeNull();
  });

  it("muda dia e horário: zera as mensagens; sem aviso por padrão, aviso pendente só se a dona escolheu", async () => {
    const id = await insert("2030-02-16T12:00:00Z");
    const res = await edit(id, { startsAt: new Date("2030-02-17T13:00:00Z") });
    expect(res).toMatchObject({ ok: true, data: { moved: true } });
    const [row] = await admin`select starts_at, ends_at, status, reminder_sent_at, reschedule_notice_at, notified_starts_at
      from appointments where id = ${id}`;
    expect(new Date(row.starts_at).toISOString()).toBe("2030-02-17T13:00:00.000Z");
    expect(new Date(row.ends_at).toISOString()).toBe("2030-02-17T14:00:00.000Z");
    expect(row).toMatchObject({ status: "pending_confirmation", reminder_sent_at: null, reschedule_notice_at: null });
    // "Salvar sem avisar": o horário novo passa a ser o que vale, nada fica pendente
    expect(new Date(row.notified_starts_at).toISOString()).toBe("2030-02-17T13:00:00.000Z");

    const told = await insert("2030-02-18T12:00:00Z");
    expect(await edit(told, { startsAt: new Date("2030-02-18T15:00:00Z") }, "now")).toMatchObject({ ok: true });
    const [t] = await admin`select reschedule_notice_at, notified_starts_at from appointments where id = ${told}`;
    expect(t.reschedule_notice_at).not.toBeNull();
    // A cliente conhece o horário antigo: o aviso diz o novo
    expect(new Date(t.notified_starts_at).toISOString()).toBe("2030-02-18T12:00:00.000Z");
  });

  it("dia/horário: recusa em cima de outro atendimento e em concluído", async () => {
    const id = await insert("2030-02-19T12:00:00Z");
    await insert("2030-02-19T15:00:00Z");
    expect(await edit(id, { startsAt: new Date("2030-02-19T15:00:00Z") })).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    const done = await insert("2030-02-20T12:00:00Z", "done");
    expect(await edit(done, { startsAt: new Date("2030-02-20T15:00:00Z") })).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
  });
});
