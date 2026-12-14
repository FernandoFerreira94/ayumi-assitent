// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MessagingOfflineError } from "@/features/messaging/port";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("parabéns automático às 9h (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, Off: string, Fail: string;
  let runBirthdays: typeof import("@/features/clients/birthday-run").runBirthdays;
  let listFailedBirthdays: typeof import("@/features/clients/birthday-run").listFailedBirthdays;
  let withTenant: typeof import("@/db/client").withTenant;
  const sent: string[] = [];
  let offline = false;
  const port = fakePort({
    sendText: async (to: string, t: string) => {
      if (offline) throw new MessagingOfflineError("fora");
      sent.push(`${to}|${t}`);
      return { id: `b${sent.length}` };
    },
  });
  const portFor = async (t: { instance: string | null }) => (t.instance?.startsWith("bday-") ? port : null);
  const NOW = new Date("2031-03-05T12:00:00Z"); // 09:00 BRT, 05/03

  const client = async (tenant: string, name: string, phone: string | null, extra = "") =>
    (
      await admin.unsafe(
        `insert into clients (tenant_id,name,phone_e164,birth_day,birth_month ${extra ? ", " + extra.split("=")[0] : ""})
         values ($1,$2,$3,5,3 ${extra ? ", " + extra.split("=")[1] : ""}) returning id`,
        [tenant, name, phone],
      )
    )[0].id as string;

  beforeAll(async () => {
    ({ runBirthdays, listFailedBirthdays } = await import("@/features/clients/birthday-run"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance, birthday_auto_send) values ('Estúdio Aniv', 'bday-on', true) returning id`;
    [{ id: Off }] =
      await admin`insert into tenants (name, whatsapp_instance, birthday_auto_send) values ('Estúdio Desligado', 'bday-off', false) returning id`;
    [{ id: Fail }] =
      await admin`insert into tenants (name, whatsapp_instance, birthday_auto_send) values ('Estúdio Falha', 'bday-fail', true) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${Off}, ${Fail})`;
    await admin.end();
  });

  it("manda 1 de 2 aniversariantes (SAIR, sem telefone, anonimizada e fora do dia não recebem) e não repete", async () => {
    await client(T, "Ana Souza", "+5511900000001");
    await client(T, "Bia Sair", "+5511900000002", "opted_out_at=now()");
    await client(T, "Cris Semfone", null);
    await client(T, "Dani Anon", "anon:x", "anonymized_at=now()");
    await admin`insert into clients (tenant_id,name,phone_e164,birth_day,birth_month) values (${T},'Eva Outro Dia','+5511900000005',6,3)`;
    await client(Off, "Fê Desligado", "+5511900000006");

    const r = await runBirthdays(portFor, NOW);
    expect(r).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(sent).toEqual([
      "+5511900000001|Feliz aniversário, Ana! 🎉 Toda a equipe do Estúdio Aniv deseja um dia lindo.",
    ]);
    // Modelo "aniversario": só o nome
    expect(port.notices).toEqual([{ kind: "aniversario", vars: { nome: "Ana" }, text: expect.any(String) }]);
    const msgs = await admin`select kind, direction, delivery from messages where tenant_id = ${T}`;
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ kind: "reminder", direction: "out" });

    // Segunda rodada no mesmo dia: nada novo
    const again = await runBirthdays(portFor, new Date(NOW.getTime() + 5 * 60_000));
    expect(again.sent).toBe(0);
    expect(again.skipped).toBe(1);
    expect(sent).toHaveLength(1);
    expect((await admin`select status from birthday_sends where tenant_id = ${T}`).map((x) => x.status)).toEqual(["sent"]);
  });

  it("duas rodadas ao mesmo tempo (dois workers) mandam uma vez só", async () => {
    sent.length = 0;
    await admin`delete from birthday_sends`;
    await admin`delete from messages where tenant_id = ${T}`;
    await Promise.all([runBirthdays(portFor, NOW), runBirthdays(portFor, NOW)]);
    expect(sent).toHaveLength(1);
  });

  it("fora da janela das 9h às 20h não envia nada", async () => {
    sent.length = 0;
    await admin`delete from birthday_sends`;
    const r = await runBirthdays(portFor, new Date("2031-03-05T10:00:00Z")); // 07:00 BRT
    expect(r).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(sent).toHaveLength(0);
    const late = await runBirthdays(portFor, new Date("2031-03-06T00:30:00Z")); // 21:30 BRT
    expect(late.sent).toBe(0);
  });

  it("chave desligada não envia", async () => {
    sent.length = 0;
    await admin`update tenants set birthday_auto_send = false where id = ${T}`;
    await admin`delete from birthday_sends`;
    expect((await runBirthdays(portFor, NOW)).sent).toBe(0);
    await admin`update tenants set birthday_auto_send = true where id = ${T}`;
  });

  it("com oferta ligada o parabéns leva o presente", async () => {
    sent.length = 0;
    await admin`delete from birthday_sends`;
    await admin`update tenants set birthday_offer_pct = 15, birthday_offer_days = 30 where id = ${T}`;
    await runBirthdays(portFor, NOW);
    expect(sent[0]).toContain("15% de desconto no próximo serviço até 04/04");
    expect((await admin`select pct from birthday_gifts where tenant_id = ${T}`)[0].pct).toBe(15);
    await admin`update tenants set birthday_offer_pct = null where id = ${T}`;
  });

  it("WhatsApp desconectado grava failed e vira aviso do sino", async () => {
    await client(Fail, "Ana Falha", "+5511900000007");
    offline = true;
    const r = await runBirthdays(portFor, NOW);
    offline = false;
    expect(r.failed).toBe(1);
    expect((await admin`select status from birthday_sends where tenant_id = ${Fail}`)[0].status).toBe("failed");
    const rows = await withTenant(Fail, (tx) => listFailedBirthdays(tx, NOW));
    expect(rows.map((x) => x.clientName)).toEqual(["Ana Falha"]);
    // Outro estabelecimento não vê (RLS)
    expect(await withTenant(T, (tx) => listFailedBirthdays(tx, NOW))).toEqual([]);
    // Dia seguinte: o aviso some
    expect(await withTenant(Fail, (tx) => listFailedBirthdays(tx, new Date("2031-03-06T15:00:00Z")))).toEqual([]);
  });
});
