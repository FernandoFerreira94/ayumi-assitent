// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** R2: quem recebe o sinal/link de um atendimento. Só quem aluga e tem chave Pix recebe fora do salão. */
d("receiverOf (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let db: typeof import("@/db/client");
  let receiver: typeof import("@/features/payments/receiver");
  let T: string, aluga: string, semChave: string, dinheiro: string, funcionaria: string, appt: string;
  const sfx = Date.now();

  beforeAll(async () => {
    vi.stubEnv("MP_CLIENT_ID", "");
    db = await import("@/db/client");
    receiver = await import("@/features/payments/receiver");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name, pix_key, address_city, deposit_mode)
      values (${"Salão Recebe " + sfx}, 'salao@pix.com', 'Santos', 'mercadopago') returning id`;
    const pro = async (name: string, pos: number, bond: string, method: string | null, details: string | null) => {
      const [r] = await admin`insert into professionals (tenant_id, display_name, position, bond, payout_method, payout_details)
        values (${T}, ${name}, ${pos}, ${bond}, ${method}, ${details}) returning id`;
      return r.id as string;
    };
    aluga = await pro("Elis", 0, "rent", "pix", "elis@pix.com");
    semChave = await pro("Sem Chave", 1, "rent", "pix", "  ");
    dinheiro = await pro("Dinheiro", 2, "rent", "cash", "elis@pix.com");
    funcionaria = await pro("Bia", 3, "employee", "pix", "bia@pix.com");
    const [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name) values (${T},'Cli') returning id`;
    [{ id: appt }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents)
      values (${T}, ${cli}, ${svc}, ${aluga}, now(), now() + interval '1 hour', 10000) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
    vi.unstubAllEnvs();
  });

  const of = (pro: string) => db.withTenant(T, (tx) => receiver.receiverOf(tx, pro));

  it("quem aluga e tem chave Pix recebe no Pix dela, mesmo com o salão no Mercado Pago", async () => {
    expect(await of(aluga)).toEqual({
      payee: "professional",
      mode: "pix_key",
      pixKey: "elis@pix.com",
      name: "Elis",
      city: "Santos",
    });
  });

  it("quem aluga sem chave, ou que recebe em dinheiro, cai no recebedor do salão", async () => {
    for (const id of [semChave, dinheiro]) {
      expect((await of(id)).payee).toBe("salon");
      expect((await of(id)).pixKey).toBe("salao@pix.com");
    }
  });

  it("funcionária com chave própria recebe pelo salão", async () => {
    const r = await of(funcionaria);
    expect(r.payee).toBe("salon");
    expect(r.pixKey).toBe("salao@pix.com");
    expect(r.name).toBe("Salão Recebe " + sfx);
  });

  it("modo do salão segue o depositMode (mercadopago)", async () => {
    expect((await of(funcionaria)).mode).toBe("mercadopago");
  });

  it("receiverForAppointment usa a profissional do atendimento", async () => {
    const r = await db.withTenant(T, (tx) => receiver.receiverForAppointment(tx, appt));
    expect(r?.payee).toBe("professional");
  });
});
