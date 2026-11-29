// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("exportar meus dados (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, C: string;
  let exportTenantData: typeof import("@/features/salon/export-data").exportTenantData;

  beforeAll(async () => {
    ({ exportTenantData } = await import("@/features/salon/export-data"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
    [{ id: C }] = await admin`insert into tenants (name) values ('Estúdio C') returning id`;

    const [{ id: ana }] =
      await admin`insert into clients (tenant_id,name,phone_e164,email) values (${A},'Ana Souza','+5511977775555','ana@t.test') returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Corte',60,8000) returning id`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${A},${ana},${svc},'2026-11-29T12:00:00Z','2026-11-29T13:00:00Z',8000,'confirmed')`;
    await admin`insert into expenses (tenant_id, spent_on, amount_cents, category, note)
      values (${A}, '2026-11-01', 15000, 'produtos', 'alicate')`;

    const [{ id: bia }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${B},'Bia Lima','+5511977776666') returning id`;
    const [{ id: svcB }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${B},'Hidratação',60,9000) returning id`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${B},${bia},${svcB},'2026-11-29T15:00:00Z','2026-11-29T16:00:00Z',9000,'confirmed')`;
    await admin`insert into expenses (tenant_id, spent_on, amount_cents, category, note)
      values (${B}, '2026-11-02', 20000, 'aluguel', 'sala')`;
  });
  afterAll(async () => admin.end());

  it("monta as planilhas do estúdio, com o nome do serviço, e não vaza o outro", async () => {
    const files = await exportTenantData(A);
    expect(files.clientes).toContain("Ana Souza");
    expect(files.clientes).toContain("ana@t.test");
    expect(files.clientes).not.toContain("Bia");
    expect(files.agendamentos).toContain("Corte");
    expect(files.agendamentos).toContain("80,00");
    expect(files.agendamentos).toContain("confirmed");
    expect(files.agendamentos).not.toContain("Hidratação");
    expect(files.agendamentos).not.toContain("Bia");
    expect(files.despesas).toContain("150,00");
    expect(files.despesas).toContain("alicate");
    expect(files.despesas).not.toContain("sala");
  });

  it("estúdio sem clientes, agendamentos ou despesas ainda traz o cabeçalho", async () => {
    const files = await exportTenantData(C);
    expect(files.clientes).toBe("﻿nome;telefone;email;observacoes");
    expect(files.agendamentos).toBe("﻿inicio;cliente;servicos;valor;status");
    expect(files.despesas).toBe("﻿data;valor;categoria;nota");
  });
});
