// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const me = { tenantId: "", userId: "dona", role: "owner" as "owner" | "professional", professionalId: null as string | null };
const session = async () => ({ ...me, userName: "x", userEmail: "x@x.com" });
vi.mock("@/lib/tenant", () => ({ requireTenant: vi.fn(session), requireWritableTenant: vi.fn(session) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const push = vi.fn(() => null);
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: push }));
let logins: { userId: string; role: "professional"; professionalId: string; name: string }[] = [];
vi.mock("@/features/team/membership", () => ({ membersOf: vi.fn(async () => logins) }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("compartilhamento de contatos (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let ana: string, bia: string, other: string;
  let actions: typeof import("@/features/contacts/share-actions");
  let share: typeof import("@/features/contacts/share");
  let db: typeof import("@/db/client");
  const row = async (table: "tenants" | "professionals" | "clients", values: Record<string, unknown>) =>
    (await admin`insert into ${admin(table)} ${admin(values)} returning id`)[0]!.id as string;
  const of = (tenant: string, pro: string) => db.withTenant(tenant, (tx) => share.shareOf(tx, pro));

  beforeAll(async () => {
    actions = await import("@/features/contacts/share-actions");
    share = await import("@/features/contacts/share");
    db = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    me.tenantId = await row("tenants", { name: "Salão Contatos" });
    other = await row("tenants", { name: "Outro" });
    ana = await row("professionals", { tenant_id: me.tenantId, display_name: "Ana", position: 0 });
    bia = await row("professionals", { tenant_id: me.tenantId, display_name: "Bia", position: 1 });
    logins = [{ userId: "u-ana", role: "professional", professionalId: ana, name: "Ana" }];
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${me.tenantId}, ${other})`;
    await admin.end();
  });

  it("sem login ligado: NO_LOGIN e nenhum aviso", async () => {
    expect(await actions.requestContacts(bia)).toMatchObject({ ok: false, code: "NO_LOGIN" });
    expect(push).not.toHaveBeenCalled();
  });

  it("segundo pedido na mesma semana: TOO_SOON", async () => {
    expect(await actions.requestContacts(ana)).toMatchObject({ ok: true });
    expect(await actions.requestContacts(ana)).toMatchObject({ ok: false, code: "TOO_SOON" });
    expect((await of(me.tenantId, ana)).status).toBe("requested");
  });

  it("importar soma e vira shared; parar não apaga clientes; outro salão não lê", async () => {
    const client = await row("clients", { tenant_id: me.tenantId, name: "X", created_by_professional_id: ana });
    await db.withTenant(me.tenantId, (tx) => share.recordImport(tx, ana, 2, new Date()));
    await db.withTenant(me.tenantId, (tx) => share.recordImport(tx, ana, 3, new Date()));
    expect(await of(me.tenantId, ana)).toMatchObject({ status: "shared", importedCount: 5 });

    Object.assign(me, { role: "professional", professionalId: ana });
    expect(await actions.stopSharing()).toMatchObject({ ok: true });
    expect((await of(me.tenantId, ana)).status).toBe("stopped");
    expect(await admin`select 1 from clients where id = ${client}`).toHaveLength(1);
    expect((await of(other, ana)).status).toBe("none");

    // Desligado em Meu perfil: o salão não pede mais
    Object.assign(me, { role: "owner", professionalId: null });
    expect(await actions.requestContacts(ana)).toMatchObject({ ok: false, code: "SHARING_STOPPED" });
    expect((await of(me.tenantId, ana)).status).toBe("stopped");
  });
});
