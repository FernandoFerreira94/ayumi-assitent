// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MpAuthError, type MpTokens, type PaymentGateway } from "@/features/payments/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2026-12-03T14:00:00Z");
const tokens = (over: Partial<MpTokens> = {}): MpTokens => ({
  accessToken: "APP_USR-access",
  refreshToken: "TG-refresh",
  publicKey: "APP_USR-pk",
  userId: "777",
  liveMode: false,
  expiresAt: new Date(now.getTime() + 180 * 86_400_000),
  ...over,
});
const fakeGw = (refresh: PaymentGateway["refresh"]) => ({ refresh }) as unknown as PaymentGateway;

d("conta Mercado Pago do estabelecimento", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let acc: typeof import("@/features/payments/accounts");

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = "segredo-de-teste-com-32-caracteres!!";
    ({ withTenant } = await import("@/db/client"));
    acc = await import("@/features/payments/accounts");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, deposit_mode) values ('Studio', 'mercadopago') returning id`;
  });
  afterAll(async () => admin.end());

  it("grava uma vez só e com o token cifrado", async () => {
    await withTenant(T, (tx) => acc.saveAccount(tx, T, tokens(), now));
    await withTenant(T, (tx) => acc.saveAccount(tx, T, tokens({ accessToken: "APP_USR-novo" }), now));
    const rows = await admin`select access_token, refresh_token, status from payment_accounts`;
    expect(rows).toHaveLength(1);
    expect(rows[0].access_token).not.toContain("APP_USR");
    expect(rows[0].refresh_token).not.toContain("TG-");
    const a = await withTenant(T, (tx) => acc.activeAccount(tx, T, fakeGw(vi.fn()), now));
    expect(a).toMatchObject({ accessToken: "APP_USR-novo", mpUserId: "777" });
  });

  it("renova quando faltam menos de 7 dias", async () => {
    await admin`update payment_accounts set expires_at = ${new Date(now.getTime() + 3 * 86_400_000)}`;
    const refresh = vi.fn().mockResolvedValue(tokens({ accessToken: "APP_USR-renovado" }));
    const a = await withTenant(T, (tx) => acc.activeAccount(tx, T, fakeGw(refresh), now));
    expect(refresh).toHaveBeenCalledWith("TG-refresh");
    expect(a?.accessToken).toBe("APP_USR-renovado");
  });

  it("revogada no Mercado Pago: marca e volta para o Pix próprio", async () => {
    await admin`update payment_accounts set expires_at = ${new Date(now.getTime() + 86_400_000)}`;
    const refresh = vi.fn().mockRejectedValue(new MpAuthError());
    expect(await withTenant(T, (tx) => acc.activeAccount(tx, T, fakeGw(refresh), now))).toBeNull();
    expect((await admin`select status from payment_accounts`)[0].status).toBe("revoked");
    expect((await admin`select deposit_mode from tenants where id = ${T}`)[0].deposit_mode).toBe("pix_key");
  });

  it("conectar (volta do Mercado Pago) já deixa o sinal pelo Mercado Pago", async () => {
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    await withTenant(T, (tx) => acc.connectAccount(tx, T, tokens(), now));
    expect((await admin`select deposit_mode from tenants where id = ${T}`)[0].deposit_mode).toBe("mercadopago");
    expect((await admin`select status from payment_accounts`)[0].status).toBe("active");
  });

  it("renovar o token não muda a escolha do estabelecimento", async () => {
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    await withTenant(T, (tx) => acc.saveAccount(tx, T, tokens(), now));
    expect((await admin`select deposit_mode from tenants where id = ${T}`)[0].deposit_mode).toBe("pix_key");
  });

  it("desconectar apaga a conta", async () => {
    await withTenant(T, (tx) => acc.disconnect(tx, T));
    expect(await admin`select 1 from payment_accounts`).toHaveLength(0);
  });
});
