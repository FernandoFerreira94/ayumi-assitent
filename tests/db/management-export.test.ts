// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

type Me = { userId: string; tenantId: string; role: "owner" | "admin" | "professional"; professionalId: string | null };
let me: Me | null = null;
vi.mock("@/lib/tenant", () => ({ findMembership: vi.fn(async () => me) }));
// `connection()` só existe dentro de uma requisição do Next
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

/**
 * Planilha da Gestão (§7, Exportar): só a dona baixa o CSV; gerente e profissional recebem 403 sem nenhum valor.
 * Com a comissão desligada a dona baixa só atendimentos, ocupação e faltas: nenhuma coluna nem valor de dinheiro.
 */
d("GET /api/gestao/planilha (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, dona: string, bia: string;
  const sfx = Date.now();
  let GET: typeof import("@/app/api/gestao/planilha/route").GET;

  const setCommission = (on: boolean) =>
    admin`insert into tenant_features (tenant_id, commission_enabled) values (${T}, ${on})
      on conflict (tenant_id) do update set commission_enabled = ${on}`;
  const call = (query = "?p=2026-11-01_2026-11-30") => GET(new Request(`http://localhost/api/gestao/planilha${query}`));

  beforeAll(async () => {
    ({ GET } = await import("@/app/api/gestao/planilha/route"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Exportar " + sfx}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: dona }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dona',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct)
      values (${T},'Bia; "a rainha"',1,'partner',60) returning id`;
    await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Cris',2)`;
    const [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${"+55119" + String(sfx).slice(-8)}) returning id`;
    const [{ id: appt }] =
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${bia}, '2026-11-03T10:00:00-03:00', '2026-11-03T11:00:00-03:00', 10000, 'done') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
      values (${T}, ${cli}, ${appt}, 'payment', 10000, 0)`;
    await setCommission(true);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const owner = (): Me => ({ userId: "u-dona", tenantId: T, role: "owner", professionalId: dona });

  it("sem login: 401", async () => {
    me = null;
    expect((await call()).status).toBe(401);
  });

  it("gerente e profissional: 403 FORBIDDEN, sem nenhum valor", async () => {
    for (const who of [
      { userId: "u-ger", tenantId: T, role: "admin" as const, professionalId: null },
      { userId: "u-bia", tenantId: T, role: "professional" as const, professionalId: bia },
    ]) {
      me = who;
      const res = await call();
      expect(res.status).toBe(403);
      const body = await res.text();
      expect(body).toBe("FORBIDDEN");
    }
  });

  it("dona com a comissão desligada: baixa a planilha sem nenhum centavo", async () => {
    await setCommission(false);
    try {
      me = owner();
      const res = await call();
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toMatch(/^text\/csv/);
      const body = (await res.text()).replace(/^\uFEFF/, "");
      const rows = body.split("\r\n");
      expect(rows[0]).toBe("Profissional;Vínculo;Atendimentos;Ocupação (%);Faltas (%)");
      expect(rows).toContain('"Bia; ""a rainha""";Parceria;1;0;0');
      expect(rows).toHaveLength(4);
      // Nenhum valor em dinheiro: nem R$, nem 100,00 recebido, nem 40,00 de parte/acerto, nem a situação do acerto
      expect(body).not.toMatch(/R\$|\d+,\d{2}|a pagar|a receber|Recebido|Acerto|Situação/);
      for (const r of rows.filter((x) => !x.startsWith('"'))) expect(r.split(";")).toHaveLength(5);
    } finally {
      await setCommission(true);
    }
  });

  it("dona: text/csv com o arquivo do mês do início do período", async () => {
    me = owner();
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toMatch(/^text\/csv/);
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="gestao-2026-11.csv"');
    const body = await res.text();
    const rows = body.replace(/^﻿/, "").split("\r\n");
    expect(rows[0]).toBe(
      "Profissional;Vínculo;Atendimentos;Ocupação (%);Faltas (%);Recebido (R$);Parte da profissional (R$);Acerto (R$);Situação",
    );
    expect(rows).toContain('"Bia; ""a rainha""";Parceria;1;0;0;100,00;40,00;40,00;a pagar');
    expect(rows).toHaveLength(4); // cabeçalho + 3 profissionais
  });

  it("filtro ?profissional=: só a linha dela; id desconhecido, só o cabeçalho", async () => {
    me = owner();
    const only = (await (await call(`?p=2026-11-01_2026-11-30&profissional=${bia}`)).text()).replace(/^﻿/, "");
    expect(only.split("\r\n")).toHaveLength(2);
    expect(only).toContain("Bia");
    const none = (await (await call("?p=atual&profissional=nao-existe")).text()).replace(/^﻿/, "");
    expect(none.split("\r\n")).toHaveLength(1);
  });
});
