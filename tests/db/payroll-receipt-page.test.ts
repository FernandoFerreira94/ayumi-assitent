// @vitest-environment node
import postgres from "postgres";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

type Me = { userId: string; tenantId: string; role: "owner" | "admin" | "professional"; professionalId: string | null };
let me: Me = { userId: "dona", tenantId: "", role: "owner", professionalId: null };
vi.mock("@/lib/tenant", () => ({
  requireTenant: vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" })),
  requireWritableTenant: vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" })),
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Recibo de pagamento (/fechamentos/<id>/recibo/<professionalId>): quem abre o quê. */
d("recibo da profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, bia: string, carla: string, dani: string, closingId: string;
  let Page: typeof import("@/app/(print)/fechamentos/[id]/recibo/[professionalId]/page").default;
  const sfx = Date.now();

  const as = (role: Me["role"], professionalId: string | null) => (me = { userId: `u-${role}`, tenantId: T, role, professionalId });
  const open = (id: string, pro: string) => Page({ params: Promise.resolve({ id, professionalId: pro }), searchParams: Promise.resolve({}) });
  const html = async (id: string, pro: string) => renderToStaticMarkup(await open(id, pro));

  beforeAll(async () => {
    Page = (await import("@/app/(print)/fechamentos/[id]/recibo/[professionalId]/page")).default;
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Studio Bela " + sfx}) returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values (${"Outro Recibo " + sfx}) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia Souza',0) returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Carla',1) returning id`;
    [{ id: closingId }] = await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${T}, '2026-12-01', '2026-12-15', 'dona') returning id`;
    await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail, status, paid_at, paid_method)
      values (${T}, ${closingId}, ${bia}, 'partner', 38, 356000, 142400, 0, 0, 142400, 'pay', '{}'::jsonb, 'paid', '2026-12-16T15:00:00-03:00', 'pix')`;
    await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
      values (${T}, ${closingId}, ${carla}, 'employee', 26, 343400, 171700, 0, -10000, 161700, 'pay', '{}'::jsonb)`;
    [{ id: dani }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dani',2) returning id`;
    await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
      values (${T}, ${closingId}, ${dani}, 'employee', 5, 50000, 25000, 0, -30000, 5000, 'receive', '{}'::jsonb)`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin.end();
  });

  it("a dona abre o recibo de qualquer profissional: salão, período, valores, forma e data", async () => {
    as("owner", null);
    const page = await html(closingId, bia);
    expect(page).toContain("Recibo de pagamento");
    expect(page).toContain(`Studio Bela ${sfx}`);
    expect(page).toContain("Bia Souza");
    expect(page).toContain("1 a 15 de dezembro de 2026");
    expect(page).toContain("R$ 3.560,00");
    expect(page).toContain("R$ 1.424,00");
    expect(page).toContain("Pix · 16/12/2026");
    expect(page).toContain("Assinatura da profissional");
    expect(page).toContain("Gerado pelo Bubbly em");
    expect(await html(closingId, carla)).toContain("Carla");
  });

  it("a Bia abre o dela (200); a Carla abre o da Bia: 404", async () => {
    as("professional", bia);
    expect(await html(closingId, bia)).toContain("Recibo de pagamento");
    as("professional", carla);
    await expect(open(closingId, bia)).rejects.toThrow("NOT_FOUND");
  });

  it("gerente: 404, mesmo com o id certo", async () => {
    as("admin", null);
    await expect(open(closingId, bia)).rejects.toThrow("NOT_FOUND");
  });

  it("outro salão, id inexistente ou lixo na URL: 404", async () => {
    me = { userId: "dona-x", tenantId: X, role: "owner", professionalId: null };
    await expect(open(closingId, bia)).rejects.toThrow("NOT_FOUND");
    as("owner", null);
    await expect(open("00000000-0000-4000-8000-000000000000", bia)).rejects.toThrow("NOT_FOUND");
    await expect(open("../../x", bia)).rejects.toThrow("NOT_FOUND");
    await expect(open(closingId, "nao-e-uuid")).rejects.toThrow("NOT_FOUND");
  });

  it("linha ainda sem pagamento: o recibo diz que o pagamento não foi registrado", async () => {
    as("owner", null);
    expect(await html(closingId, carla)).toContain("Pagamento ainda não registrado");
  });

  it("funcionária cujo desconto passa da parte (receive sem aluguel): 'A acertar', nunca 'aluguel'", async () => {
    as("owner", null);
    const page = await html(closingId, dani);
    expect(page).not.toMatch(/[Aa]luguel do período|Total do aluguel/);
    expect(page).toContain("Parte da profissional");
    expect(page).toContain("A acertar");
    expect(page).toContain("R$ 250,00");
  });
});
