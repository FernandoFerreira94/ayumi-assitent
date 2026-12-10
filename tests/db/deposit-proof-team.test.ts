// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Actor = { tenantId: string; role: "owner" | "admin" | "professional"; professionalId: string | null };
const me: { actor: Actor | null } = { actor: null };
vi.mock("@/lib/tenant", () => ({
  requireTenant: async () => ({ userId: "u", userName: "u", userEmail: "u@x.com", ...me.actor! }),
  requireWritableTenant: async () => ({ userId: "u", userName: "u", userEmail: "u@x.com", ...me.actor! }),
  findMembership: async () => me.actor,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/features/messaging/evolution", () => ({ messagingForInstance: () => null }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Comprovante do sinal (#311) no estabelecimento com equipe: a profissional vê e resolve só os dos atendimentos dela;
 * dona e gerente, todos. A regra vale no servidor em cada ação (não só na lista do alerta).
 */
d("comprovantes do sinal por profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, ana: string, bia: string;
  let proofAna: string, proofBia: string, apptAna: string;
  const sfx = Date.now();
  const at = (h: number) => new Date(Date.now() + h * 3_600_000);
  const actions = () => import("@/features/deposit-proofs/actions");
  const as = (role: Actor["role"], professionalId: string | null) => (me.actor = { tenantId: T, role, professionalId });

  let seq = 0;
  const proof = async (prof: string, n: number) => {
    const phone = "+5511" + String(sfx).slice(-7) + String(++seq).padStart(2, "0");
    const [{ id: c }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},${"Cliente " + n},${phone}) returning id`;
    const [{ id: a }] =
      await admin`insert into appointments (tenant_id,professional_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents)
      values (${T},${prof},${c},${S},${at(20 + n)},${at(21 + n)},10000,'pending_confirmation',3000) returning id`;
    const [{ id }] =
      await admin`insert into deposit_proofs (tenant_id, client_id, appointment_id, mime, image, status, reason, amount_cents)
      values (${T}, ${c}, ${a}, 'image/png', ${Buffer.from("89504e47", "hex")}, 'unreadable', 'ai_failed', null) returning id`;
    return { id: id as string, appt: a as string };
  };
  const resolved = async (id: string) =>
    (await admin`select resolved_at from deposit_proofs where id = ${id}`)[0].resolved_at as Date | null;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Estab DP " + sfx}) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
  });
  beforeEach(async () => {
    await admin`delete from deposit_proofs where tenant_id = ${T}`;
    await admin`delete from client_ledger where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    ({ id: proofAna, appt: apptAna } = await proof(ana, 1));
    ({ id: proofBia } = await proof(bia, 2));
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("alerta: a Ana vê só o dela; dona e gerente veem os dois", async () => {
    const { loadOpenProofs } = await actions();
    as("professional", ana);
    const mine = await loadOpenProofs();
    expect(mine.ok && mine.data.map((p) => p.id)).toEqual([proofAna]);
    for (const role of ["owner", "admin"] as const) {
      as(role, null);
      const all = await loadOpenProofs();
      expect(all.ok && all.data.map((p) => p.id).sort()).toEqual([proofAna, proofBia].sort());
    }
  });

  it("a Ana não aceita, não pede diferença e não descarta o comprovante da Bia (nada muda)", async () => {
    const { acceptProofAction, requestDifferenceAction, dismissProofAction } = await actions();
    as("professional", ana);
    expect(await acceptProofAction(proofBia)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await requestDifferenceAction(proofBia)).toMatchObject({ ok: false });
    expect(await dismissProofAction(proofBia)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await resolved(proofBia)).toBeNull();
  });

  it("a Ana resolve o dela; a gerente resolve o da Bia", async () => {
    const { acceptProofAction, dismissProofAction } = await actions();
    as("professional", ana);
    expect((await acceptProofAction(proofAna)).ok).toBe(true);
    expect((await admin`select status from appointments where id = ${apptAna}`)[0].status).toBe("confirmed");
    as("admin", null);
    expect((await dismissProofAction(proofBia)).ok).toBe(true);
    expect(await resolved(proofBia)).not.toBeNull();
  });

  it("profissional sem agenda ligada ao login não vê nem resolve nenhum", async () => {
    const { loadOpenProofs, dismissProofAction } = await actions();
    as("professional", null);
    const r = await loadOpenProofs();
    expect(r.ok && r.data).toEqual([]);
    expect(await dismissProofAction(proofAna)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("Ver comprovante: a Ana abre o dela e recebe 404 no da Bia", async () => {
    const { GET } = await import("@/app/api/deposit-proofs/[id]/route");
    const get = (id: string) => GET(new Request("http://x"), { params: Promise.resolve({ id }) } as never);
    as("professional", ana);
    expect((await get(proofAna)).status).toBe(200);
    expect((await get(proofBia)).status).toBe(404);
    as("owner", null);
    expect((await get(proofBia)).status).toBe(200);
  });
});
