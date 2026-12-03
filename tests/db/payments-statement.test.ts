// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Dezembro de 2030 (UTC-3 fixo): [01/12 03:00Z, 01/01 03:00Z)
const range: [Date, Date] = [new Date("2030-12-01T03:00:00Z"), new Date("2031-01-01T03:00:00Z")];
const now = new Date("2030-12-10T15:00:00Z");

d("página Pagamentos: extrato do mês (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, ana: string, bia: string, svc: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let st: typeof import("@/features/payments/statement");

  const appt = async (client: string, startsAt: string, extra: { requested?: number; status?: string } = {}) => {
    const [{ id }] = await admin`insert into appointments
      (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents,created_at)
      values (${T},${client},${svc},10000,${startsAt},${new Date(new Date(startsAt).getTime() + 3600_000)},
        ${extra.status ?? "pending_confirmation"},${extra.requested ?? null},'2030-12-05T12:00Z') returning id`;
    return id as string;
  };
  const pay = async (client: string, a: string | null, cents: number, at: string, over: Record<string, unknown> = {}) => {
    const [{ id }] = await admin`insert into client_ledger
      (tenant_id,client_id,appointment_id,kind,amount_cents,method,reason,external_id,reverses_id,occurred_at)
      values (${T},${client},${a},${(over.kind as string) ?? "payment"},${cents},${(over.method as string) ?? "pix"},
        ${(over.reason as string) ?? null},${(over.externalId as string) ?? null},${(over.reverses as string) ?? null},${at}) returning id`;
    return id as string;
  };

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    st = await import("@/features/payments/statement");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Extrato') returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values ('Outro Extrato') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,10000) returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511900000001') returning id`;
    [{ id: bia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Rocha','+5511900000002') returning id`;
    const [{ id: outro }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T2},'De Outro','+5511900000003') returning id`;
    await admin`insert into client_ledger (tenant_id,client_id,kind,amount_cents,occurred_at) values (${T2},${outro},'payment',99900,'2030-12-05T12:00Z')`;

    // 1) Sinal pelo Mercado Pago, pago
    const a1 = await appt(ana, "2030-12-12T17:00Z", { requested: 3000 });
    await pay(ana, a1, 3000, "2030-12-05T17:32Z", { externalId: "mp:ORD1", reason: "Sinal pelo Mercado Pago" });
    // 2) Comprovante aceito
    const a2 = await appt(bia, "2030-12-13T12:00Z", { requested: 2500 });
    await pay(bia, a2, 2500, "2030-12-06T12:00Z");
    await admin`insert into deposit_proofs (tenant_id,client_id,appointment_id,status,amount_cents) values (${T},${bia},${a2},'accepted',2500)`;
    // 3) Pagamento anulado (não aparece, nem a anulação)
    const wrong = await pay(ana, a1, 7000, "2030-12-07T12:00Z");
    await pay(ana, a1, -7000, "2030-12-07T12:05Z", { reverses: wrong });
    // 4) Devolução de crédito
    await pay(ana, null, 1000, "2030-12-08T12:00Z", { kind: "refund", reason: "Devolvido ao cliente" });
    // 5) Fora do mês: não aparece
    await pay(ana, a1, 500, "2030-11-20T12:00Z");
    // 6) Link do Mercado Pago aberto (aguardando) e outro vencido
    const a3 = await appt(bia, "2030-12-20T12:00Z", { requested: 3000 });
    await admin`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,status,link_token_hash,expires_at,created_at)
      values (${T},${a3},${bia},3000,'open','h1','2030-12-11T12:00Z','2030-12-10T12:00Z')`;
    const a4 = await appt(ana, "2030-12-09T12:00Z", { requested: 2000 });
    await admin`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,status,link_token_hash,expires_at,created_at)
      values (${T},${a4},${ana},2000,'open','h2','2030-12-08T12:00Z','2030-12-07T12:00Z')`;
    // 7) Sinal pedido pelo Pix próprio, sem pagar; e um cancelado (some)
    await appt(ana, "2030-12-22T12:00Z", { requested: 4000 });
    await appt(bia, "2030-12-23T12:00Z", { requested: 4000, status: "cancelled" });
    // 8) Crédito: Ana tem 1500 guardado
    await pay(ana, null, 2500, "2030-10-01T12:00Z", { kind: "credit_in" });
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${T2})`;
    await admin.end();
  });

  it("junta extrato, links e Pix pedido do mês, só do estabelecimento", async () => {
    const moves = await withTenant(T, (tx) => st.loadStatement(tx, range, now));
    const by = (k: string) => moves.filter((m) => m.kind === k);

    expect(by("paid").map((m) => [m.clientName, m.source, m.cents]).sort()).toEqual([
      ["Ana Souza", "mercadopago", 3000],
      ["Bia Rocha", "proof", 2500],
    ]);
    const mp = by("paid").find((m) => m.source === "mercadopago")!;
    // falta no dia = 10000 − 3000 (sinal) − 500 (pago em novembro)
    expect(mp).toMatchObject({ service: "Escova", restCents: 6500 });
    expect(by("paid").find((m) => m.source === "proof")!.proofId).toBeTruthy();

    expect(by("refund")).toEqual([expect.objectContaining({ cents: 1000, appointmentId: null, reason: "Devolvido ao cliente" })]);
    expect(by("waiting").map((m) => [m.source, m.cents]).sort()).toEqual([
      ["mercadopago", 3000],
      ["pix_key", 4000],
    ]);
    expect(by("expired").map((m) => [m.source, m.cents])).toEqual([["mercadopago", 2000]]);
    expect(moves.some((m) => m.clientName === "De Outro")).toBe(false);
  });

  it("crédito guardado: soma dos saldos positivos", async () => {
    // Ana: +2500 crédito, −1000 devolvido = 1500
    expect(await withTenant(T, (tx) => st.creditTotals(tx))).toEqual({ cents: 1500, clients: 1 });
  });
});
