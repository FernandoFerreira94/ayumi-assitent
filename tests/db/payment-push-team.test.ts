// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProofReading } from "@/features/deposit-proofs/rules";

vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
  nextSendable: (t: Date) => t,
}));

const sent: { endpoint: string; title: string }[] = [];
const port = {
  send: async (s: { endpoint: string }, p: { title: string }) =>
    void sent.push({ endpoint: s.endpoint, title: p.title }),
};
// Pago no Mercado Pago: o push sai de pushFromEnv; o WhatsApp não sai (sem Evolution no teste)
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => port }));
vi.mock("@/features/messaging/evolution", () => ({ messagingForInstance: () => null }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Sinal pago (comprovante lido pela IA, #311, ou Mercado Pago, #310) no estabelecimento com equipe: o push vai à
 * profissional do atendimento e a dona/gerente, como a resposta da cliente (A5). As outras profissionais não recebem.
 */
d("push do sinal pago vai à profissional do atendimento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, ana: string, bia: string;
  const sfx = Date.now();
  const u = { dona: `sp-dona-${sfx}`, gerente: `sp-ger-${sfx}`, ana: `sp-ana-${sfx}`, bia: `sp-bia-${sfx}` };
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000);
  const who = () => sent.map((s) => s.endpoint.split("/").pop()!).sort();
  const phone = "+5511" + String(sfx).slice(-8) + "7";
  const sent1 = async () => ({ id: `w${Math.random()}` });
  const wa = { sendText: sent1, sendNotice: sent1 };

  const appt = async (prof: string, h: number) => {
    await admin`update appointments set status = 'cancelled' where client_id = ${C}`;
    return (
      await admin`insert into appointments (tenant_id,professional_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents,created_at)
      values (${T},${prof},${C},${S},${at(h)},${at(h + 1)},10000,'pending_confirmation',3000,${at(-1)}) returning id`
    )[0].id as string;
  };

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance, pix_key) values (${"Estab SP " + sfx}, ${"sp-" + sfx}, 'pix@sp.com') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Lima',${phone}) returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    const mk = async (k: keyof typeof u, role: string, prof: string | null) => {
      await admin`insert into "user" (id, name, email, "createdAt") values (${u[k]}, ${k}, ${u[k] + "@x.com"}, now())`;
      await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${u[k]}, ${T}, ${role}, ${prof})`;
      await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, ${u[k]}, ${"https://push.test/" + k}, 'p', 'a')`;
    };
    await mk("dona", "owner", null);
    await mk("gerente", "admin", null);
    await mk("ana", "professional", ana);
    await mk("bia", "professional", bia);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    for (const id of Object.values(u)) await admin`delete from "user" where id = ${id}`;
    await admin.end();
  });

  it("comprovante que bate: push à Ana (dona do atendimento), à dona e à gerente; a Bia não recebe", async () => {
    await appt(ana, 30);
    sent.length = 0;
    const reading: ProofReading = {
      isReceipt: true,
      amountCents: 3000,
      paidAt: new Date(now.getTime() - 60_000),
      txnId: `E${sfx}`,
      payee: "yes",
      confidence: 0.95,
    };
    const { handleInbound } = await import("@/features/messaging/inbound");
    await handleInbound(
      {
        tenantId: T,
        externalId: `sp-in-${sfx}`,
        fromMe: false,
        phoneDigits: phone.slice(1),
        text: "[foto]",
        media: true,
        attachment: { kind: "image", mime: "image/png" },
      },
      {
        portFor: async () => wa,
        push: port,
        now,
        proofs: {
          fetchMedia: async () => ({ mime: "image/png", data: Buffer.from("89504e47", "hex") }),
          read: async () => reading,
        },
      },
    );
    expect(sent[0]?.title).toMatch(/pagou o sinal/);
    expect(who()).toEqual(["ana", "dona", "gerente"]);
  });

  it("Mercado Pago pago: push à Bia (dona do atendimento), à dona e à gerente; a Ana não recebe", async () => {
    const id = await appt(bia, 50);
    const paidAt = new Date();
    await admin`insert into payments_online (tenant_id, appointment_id, client_id, amount_cents, status, method, link_token_hash, expires_at, paid_at)
      values (${T}, ${id}, ${C}, 3000, 'paid', 'pix', ${"h-" + sfx}, ${at(2)}, ${paidAt})`;
    sent.length = 0;
    const { sendDepositNoticesNow } = await import("@/features/payments/notify");
    await sendDepositNoticesNow(T, paidAt);
    expect(sent[0]?.title).toMatch(/pagou o sinal/);
    expect(who()).toEqual(["bia", "dona", "gerente"]);
  });
});
