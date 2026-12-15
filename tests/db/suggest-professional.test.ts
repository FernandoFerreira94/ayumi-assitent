// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Empresa: a sugestão de "Quem vai atender?" vem do histórico da cliente. */
d("sugerir profissional pelo histórico (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, dona: string, bia: string;
  let n = 0;
  let suggest: typeof import("@/features/appointments/suggest-professional").suggestProfessional;
  let withTenant: typeof import("@/db/client").withTenant;

  beforeAll(async () => {
    ({ suggestProfessional: suggest } = await import("@/features/appointments/suggest-professional"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Sugestão " + Date.now()}) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    const pro = async (name: string, position: number) =>
      (await admin`insert into professionals (tenant_id, display_name, position) values (${T}, ${name}, ${position}) returning id`)[0]!
        .id as string;
    dona = await pro("Dona", 1);
    bia = await pro("Bia", 2);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  async function cliente() {
    const phone = "+5511" + String(Date.now()).slice(-7) + String(++n).padStart(2, "0");
    return (await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${phone}) returning id`)[0]!
      .id as string;
  }
  /** Cada visita num dia próprio; `day` maior = mais recente. */
  async function visit(client: string, pro: string, day: number, status = "done") {
    const at = `2030-03-${String(day).padStart(2, "0")}T${String(8 + (++n % 10)).padStart(2, "0")}:00:00-03:00`;
    await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
      values (${T},${client},${svc},${pro},${at},${at}::timestamptz + interval '1 hour',8000,${status})`;
  }
  const ask = (client: string, active: string[]) => withTenant(T, (tx) => suggest(tx, client, active));

  it("a mais frequente; desativada não conta; sem histórico = ninguém", async () => {
    const c = await cliente();
    await visit(c, bia, 1);
    await visit(c, bia, 2);
    await visit(c, bia, 3);
    await visit(c, dona, 4);
    expect(await ask(c, [dona, bia])).toBe(bia);
    expect(await ask(c, [dona])).toBe(dona);
    expect(await ask(await cliente(), [dona, bia])).toBeNull();
  });

  it("empate: a do atendimento mais recente; cancelado não conta", async () => {
    const c = await cliente();
    await visit(c, bia, 5);
    await visit(c, dona, 6);
    await visit(c, bia, 7, "cancelled");
    expect(await ask(c, [dona, bia])).toBe(dona);
  });
});
