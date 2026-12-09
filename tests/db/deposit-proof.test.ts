// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProofReading } from "@/features/deposit-proofs/rules";
import { fakePort } from "../fake-port";

vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
  nextSendable: (t: Date) => t,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("comprovante do sinal pelo WhatsApp (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000);
  const sent: string[] = [];
  let seq = 0;
  const port = fakePort({ sendText: async (_: string, t: string) => (sent.push(t), { id: `pr${++seq}` }) });
  const reading = { next: null as ProofReading | null, file: true, calls: 0 };
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  const deps = {
    portFor: async () => port,
    push: null,
    now,
    proofs: {
      fetchMedia: async () => (reading.file ? { mime: "image/png", data: png } : null),
      read: async () => (reading.calls++, reading.next),
    },
  };
  let msgN = 0;
  const photo = () => ({
    tenantId: T,
    externalId: `in${++msgN}`,
    fromMe: false,
    phoneDigits: "5511977770003",
    text: "[foto]",
    media: true,
    attachment: { kind: "image" as const, mime: "image/png" },
  });
  const good = (over: Partial<ProofReading> = {}): ProofReading => ({
    isReceipt: true,
    amountCents: 3000,
    paidAt: new Date(now.getTime() - 60_000),
    txnId: `E${Math.random().toString().slice(2, 14)}`,
    payee: "yes",
    confidence: 0.95,
    ...over,
  });

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance, pix_key, owner_name) values ('Estúdio P', 'studio-p', 'pix@p.com', 'Ana Paula') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Lima','+5511977770003') returning id`;
  });
  afterAll(async () => admin.end());

  /** Um horário por teste, cancelando os anteriores (o comprovante vai para o sinal pendente mais próximo) */
  const appt = async (h = 30) => {
    await admin`update appointments set status = 'cancelled' where client_id = ${C}`;
    return (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents,created_at)
      values (${T},${C},${S},${at(h)},${at(h + 1)},10000,'pending_confirmation',3000,${at(-1)}) returning id`
    )[0].id as string;
  };
  const handle = async () => (await import("@/features/messaging/inbound")).handleInbound(photo(), deps);
  const paid = async (id: string) =>
    (
      await admin`select coalesce(sum(amount_cents),0)::int as n from client_ledger where appointment_id = ${id} and kind = 'payment'`
    )[0].n;
  const proofOf = async (id: string) =>
    (await admin`select * from deposit_proofs where appointment_id = ${id} order by created_at desc`)[0];
  const status = async (id: string) => (await admin`select status from appointments where id = ${id}`)[0].status;

  it("comprovante que bate: registra o sinal, confirma e manda o recibo na hora", async () => {
    const id = await appt();
    sent.length = 0;
    reading.next = good();
    expect(await handle()).toEqual({ handled: true, intent: null, appointmentId: id });
    expect(await paid(id)).toBe(3000);
    expect(await status(id)).toBe("confirmed");
    const p = await proofOf(id);
    expect(p.status).toBe("confirmed");
    expect(p.resolved_at).not.toBeNull();
    expect(Buffer.from(p.image).equals(png)).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^Recebi seu sinal de R\$/);
  });

  it("portFor falhando não derruba o fluxo do comprovante (segue sem porta, sem recibo)", async () => {
    const id = await appt();
    sent.length = 0;
    reading.next = good();
    const { handleInbound } = await import("@/features/messaging/inbound");
    const failing = { ...deps, portFor: async () => Promise.reject(new Error("porta fora")) };
    await expect(handleInbound(photo(), failing)).resolves.toEqual({ handled: true, intent: null, appointmentId: id });
    expect(await paid(id)).toBe(3000);
    expect(sent).toHaveLength(0);
  });

  it("mesmo comprovante de novo (ID repetido): não confirma, pede desculpas e a profissional decide", async () => {
    const first = await appt();
    reading.next = good({ txnId: "EREPETIDO123" });
    await handle();
    expect(await status(first)).toBe("confirmed");
    const id = await appt(50);
    sent.length = 0;
    await handle();
    const p = await proofOf(id);
    expect(p).toMatchObject({ status: "unreadable", reason: "repeated" });
    expect(await status(id)).toBe("pending_confirmation");
    expect(sent).toEqual([expect.stringContaining("não consegui fazer a leitura do comprovante")]);
  });

  it("pago a menos: avisa a cliente, fica no alerta; pedir a diferença registra o parcial e manda o que falta; o 2º comprovante confirma", async () => {
    const id = await appt();
    sent.length = 0;
    reading.next = good({ amountCents: 1500 });
    await handle();
    expect(await proofOf(id)).toMatchObject({ status: "short", amount_cents: 1500 });
    expect(sent).toEqual(["Recebi seu comprovante 💜 Vou conferir e já te confirmo por aqui."]);
    expect(await paid(id)).toBe(0);

    const { withTenant } = await import("@/db/client");
    const { listOpenProofs, requestDifference } = await import("@/features/deposit-proofs/core");
    const open = await withTenant(T, (tx) => listOpenProofs(tx, now));
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ status: "short", amountCents: 1500, leftCents: 3000, hasImage: true });
    expect(open[0].differencePreview).toContain("do seu sinal");

    sent.length = 0;
    expect(await requestDifference(T, open[0].id, port, now)).toEqual({ ok: true, data: undefined });
    expect(await paid(id)).toBe(1500);
    expect(await status(id)).toBe("pending_confirmation");
    expect(sent[0]).toContain("Para confirmar, falta");
    expect(sent[1]).toMatch(/^000201/);
    expect(await withTenant(T, (tx) => listOpenProofs(tx, now))).toHaveLength(0);

    // A cliente manda o resto: soma e confirma sozinho
    sent.length = 0;
    reading.next = good({ amountCents: 1500 });
    await handle();
    expect(await paid(id)).toBe(3000);
    expect(await status(id)).toBe("confirmed");
    expect(sent[0]).toMatch(/^Recebi seu sinal de R\$/);
  });

  it("aceitar o valor menor: o sinal passa a ser o que ela pagou e o horário confirma", async () => {
    const id = await appt();
    reading.next = good({ amountCents: 2000 });
    await handle();
    const { acceptProof } = await import("@/features/deposit-proofs/core");
    sent.length = 0;
    expect((await acceptProof(T, (await proofOf(id)).id, port, now)).ok).toBe(true);
    expect(await paid(id)).toBe(2000);
    expect(await status(id)).toBe("confirmed");
    expect(
      (await admin`select deposit_requested_cents from appointments where id = ${id}`)[0].deposit_requested_cents,
    ).toBe(2000);
    expect(sent[0]).toMatch(/^Recebi seu sinal de R\$/);
    expect((await proofOf(id)).status).toBe("accepted");
  });

  it("IA não leu: desculpas uma vez só (várias fotos seguidas), imagem guardada; 'não é comprovante' tira do alerta", async () => {
    const id = await appt();
    sent.length = 0;
    reading.next = null;
    await handle();
    await handle();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Vou acionar a profissional");
    const { proofFile, dismissProof } = await import("@/features/deposit-proofs/core");
    const p = await proofOf(id);
    expect((await proofFile(T, p.id))?.mime).toBe("image/png");
    expect((await dismissProof(T, p.id, now)).ok).toBe(true);
    expect(await status(id)).toBe("pending_confirmation");
  });

  it("IA desligada no salão: só 'recebi', a profissional confere", async () => {
    const id = await appt();
    await admin`update tenants set ai_enabled = false where id = ${T}`;
    sent.length = 0;
    reading.next = good();
    await handle();
    await admin`update tenants set ai_enabled = true where id = ${T}`;
    expect(await proofOf(id)).toMatchObject({ status: "unreadable", reason: "ai_off" });
    expect(sent).toEqual(["Recebi seu comprovante 💜 Vou conferir e já te confirmo por aqui."]);
  });

  it("sinal pelo Mercado Pago: a IA não lê, só 'recebi', a profissional confere", async () => {
    const id = await appt();
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${T}`;
    sent.length = 0;
    reading.next = good();
    reading.calls = 0;
    await handle();
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    expect(await proofOf(id)).toMatchObject({ status: "unreadable", reason: "mp_mode" });
    expect(reading.calls).toBe(0);
    expect(sent).toEqual(["Recebi seu comprovante 💜 Vou conferir e já te confirmo por aqui."]);
  });

  it("foto sem sinal pendente segue como conversa (nenhum comprovante gravado)", async () => {
    await admin`update appointments set status = 'cancelled' where client_id = ${C}`;
    const before = (await admin`select count(*)::int as n from deposit_proofs`)[0].n;
    reading.next = good();
    await handle();
    expect((await admin`select count(*)::int as n from deposit_proofs`)[0].n).toBe(before);
  });

  it("outro estúdio não vê o comprovante (RLS)", async () => {
    const [{ id: other }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    const [p] = await admin`select id from deposit_proofs limit 1`;
    const { proofFile } = await import("@/features/deposit-proofs/core");
    expect(await proofFile(other, p.id)).toBeNull();
  });
});
