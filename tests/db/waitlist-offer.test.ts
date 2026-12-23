// @vitest-environment node
import postgres from "postgres";
import { MessagingQuotaError, MessagingRejectedError } from "@/features/messaging/port";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-16"; // quinta
const DATE2 = "2030-05-23";

d("oferta da vaga pelo WhatsApp (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, semFone: string, sair: string, curto: string, comSinal: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let offer: typeof import("@/features/waitlist/offer");
  let rules: typeof import("@/features/waitlist/answer-rules");
  const NOW = new Date("2030-05-14T12:00:00-03:00");
  const sent: { to: string; body: string }[] = [];
  const port = {
    sendText: async (to: string, body: string) => {
      sent.push({ to, body });
      return { id: "wamid-1" };
    },
  };
  const deps = { portFor: async () => fakePort(port), now: NOW };

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    offer = await import("@/features/waitlist/offer");
    rules = await import("@/features/waitlist/answer-rules");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance, deposit_pct) values ('Estúdio Oferta','inst-oferta',40) returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977300001') returning id`;
    [{ id: semFone }] = await admin`insert into clients (tenant_id,name) values (${T},'Sem Fone') returning id`;
    [{ id: sair }] = await admin`insert into clients (tenant_id,name,phone_e164,opted_out_at) values (${T},'Bia Sair','+5511977300002',now()) returning id`;
    [{ id: curto }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    [{ id: comSinal }] = await admin`insert into services (tenant_id,name,duration_min,price_cents,deposit_required) values (${T},'Coloração',90,9000,true) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${T},4,'14:00','17:00')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const reset = async () => {
    await admin`delete from waitlist_entries where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from messages where tenant_id = ${T}`;
    sent.length = 0;
  };
  const entry = async (client: string, service: string, expires = "2030-06-10") =>
    (await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at)
      values (${T},${client},${[service]}::uuid[],'{4}','{tarde}',${expires}::timestamptz) returning id`)[0].id as string;
  const send = (entryId: string, time = "14:00", date = DATE, depositCents: number | null = null) =>
    offer.sendOffer(T, { entryId, date, time, depositCents }, deps);

  it("envia o texto da oferta e grava offered", async () => {
    await reset();
    const id = await entry(ana, curto);
    const res = await send(id, "14:00", DATE, 1500);
    expect(res.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("+5511977300001");
    expect(sent[0].body).toBe(
      rules.offerText({ clientName: "Ana Souza", date: DATE, time: "14:00", service: "Corte", depositCents: 1500 }),
    );
    const [o] = await admin`select * from waitlist_offers where entry_id = ${id}`;
    expect(o).toMatchObject({ stage: "offered", question_external_id: "wamid-1", deposit_cents: 1500, service_ids: [curto] });
    expect(o.question_at.getTime()).toBe(NOW.getTime());
    const [m] = await admin`select kind, external_id from messages where tenant_id = ${T}`;
    expect(m).toMatchObject({ kind: "waitlist", external_id: "wamid-1" });
  });

  it("horário ocupado devolve SLOT_TAKEN e não envia", async () => {
    await reset();
    const id = await entry(ana, curto);
    await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${T},${sair},${curto},5000,${DATE + " 14:00-03"}::timestamptz,${DATE + " 15:00-03"}::timestamptz,${DATE + " 15:00-03"}::timestamptz,'confirmed')`;
    const res = await send(id);
    expect(res).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(sent).toHaveLength(0);
    expect(await admin`select 1 from waitlist_offers where entry_id = ${id}`).toHaveLength(0);
  });

  it("cliente com SAIR devolve CLIENT_OPTED_OUT e não envia", async () => {
    await reset();
    const id = await entry(sair, curto);
    expect(await send(id)).toMatchObject({ ok: false, code: "CLIENT_OPTED_OUT" });
    expect(sent).toHaveLength(0);
  });

  it("sem telefone devolve NO_PHONE", async () => {
    await reset();
    const id = await entry(semFone, curto);
    expect(await send(id)).toMatchObject({ ok: false, code: "NO_PHONE" });
    expect(sent).toHaveLength(0);
  });

  it("entrada vencida ou inexistente devolve NOT_FOUND; sem porta devolve WHATSAPP_OFFLINE", async () => {
    await reset();
    const old = await entry(ana, curto, "2030-05-01");
    expect(await send(old)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    const id = await entry(ana, comSinal);
    const res = await offer.sendOffer(T, { entryId: id, date: DATE, time: "14:00", depositCents: null }, { portFor: async () => null, now: NOW });
    expect(res).toMatchObject({ ok: false, code: "WHATSAPP_OFFLINE" });
  });

  it("segunda oferta da mesma entrada fecha a primeira como kept", async () => {
    await reset();
    const id = await entry(ana, curto);
    expect((await send(id, "14:00", DATE)).ok).toBe(true);
    expect((await send(id, "15:00", DATE2)).ok).toBe(true);
    const rows = await admin`select stage, slot_start from waitlist_offers where entry_id = ${id} order by slot_start`;
    expect(rows.map((r) => r.stage)).toEqual(["kept", "offered"]);
  });

  it("segunda chamada em menos de 60 s não envia de novo", async () => {
    await reset();
    const id = await entry(ana, curto);
    expect((await send(id)).ok).toBe(true);
    expect(await send(id)).toMatchObject({ ok: false, code: "LINK_RATE_LIMITED" });
    expect(sent).toHaveLength(1);
    const later = { portFor: async () => fakePort(port), now: new Date(NOW.getTime() + 61_000) };
    expect((await offer.sendOffer(T, { entryId: id, date: DATE, time: "14:00", depositCents: null }, later)).ok).toBe(true);
    expect(sent).toHaveLength(2);
  });

  it("falha de envio desfaz a oferta (stage volta) e devolve o código", async () => {
    await reset();
    const id = await entry(ana, curto);
    const failing = {
      portFor: async () => fakePort({ sendText: async () => { throw new MessagingRejectedError("bad"); } }),
      now: NOW,
    };
    const input = { entryId: id, date: DATE, time: "14:00", depositCents: null };
    // sem linha anterior: fica 'notified', sem pergunta pendente
    expect(await offer.sendOffer(T, input, failing as never)).toMatchObject({ ok: false, code: "WHATSAPP_INVALID_NUMBER" });
    const [first] = await admin`select stage from waitlist_offers where entry_id = ${id}`;
    expect(first.stage).toBe("notified");
    // com linha 'declined' anterior: volta ao que era
    await admin`update waitlist_offers set stage = 'declined', answered_at = ${NOW} where entry_id = ${id}`;
    expect(await offer.sendOffer(T, input, failing as never)).toMatchObject({ ok: false, code: "WHATSAPP_INVALID_NUMBER" });
    const [o] = await admin`select stage, question_at from waitlist_offers where entry_id = ${id}`;
    expect(o.stage).toBe("declined");
    expect(o.question_at).toBeNull();
    expect((await send(id)).ok).toBe(true);
  });

  it("sem saldo ou com envios pausados: diz o motivo, sem mandar reconectar", async () => {
    await reset();
    const id = await entry(ana, curto);
    const input = { entryId: id, date: DATE, time: "14:00", depositCents: null };
    for (const [reason, code] of [["no_balance", "MESSAGES_EXHAUSTED"], ["paused", "MESSAGES_PAUSED"]] as const) {
      const portFor = async () => fakePort({ sendText: async (): Promise<{ id: string }> => { throw new MessagingQuotaError(reason); } });
      expect(await offer.sendOffer(T, input, { portFor, now: NOW })).toMatchObject({ ok: false, code });
    }
  });

  it("depositCents 0 grava null", async () => {
    await reset();
    const id = await entry(ana, curto);
    expect((await send(id, "14:00", DATE, 0)).ok).toBe(true);
    const [o] = await admin`select deposit_cents from waitlist_offers where entry_id = ${id}`;
    expect(o.deposit_cents).toBeNull();
    expect(sent[0].body).not.toContain("sinal");
  });

  it("offerDraft liga o sinal quando algum serviço tem deposit_required e sugere depositPct do total", async () => {
    await reset();
    const id = await entry(ana, comSinal);
    const r = await withTenant(T, (tx) => offer.offerDraft(tx, id, DATE, "14:00"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      clientName: "Ana Souza",
      service: "Coloração",
      serviceIds: [comSinal],
      totalCents: 9000,
      depositDefaultOn: true,
      suggestedDepositCents: 3600,
    });
    expect(r.data.preview).toContain("sinal de");
    const id2 = await entry(ana, curto);
    const r2 = await withTenant(T, (tx) => offer.offerDraft(tx, id2, DATE, "14:00"));
    expect(r2.ok && r2.data.depositDefaultOn).toBe(false);
    expect(r2.ok && r2.data.preview).not.toContain("sinal");
  });
});
