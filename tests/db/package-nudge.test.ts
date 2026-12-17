// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("aviso automático do saldo do pacote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let On: string, Off: string;
  let runPackageNudges: typeof import("@/features/wallet/package-nudge").runPackageNudges;
  const sent: string[] = [];
  const port = fakePort({
    sendText: async (to: string, t: string) => {
      sent.push(`${to}|${t}`);
      return { id: `n${sent.length}` };
    },
  });
  const portFor = async (t: { instance: string | null }) => (t.instance?.startsWith("pnudge-") ? port : null);
  const NOW = new Date("2031-03-05T13:00:00Z"); // 10:00 BRT, 05/03/2031

  // Pacote de 6 sessões vendido em `soldOn`, com `used` sessões usadas
  async function pkg(tenant: string, name: string, phone: string | null, soldOn: string, expiresOn: string | null, extra = "") {
    const [cli] = await admin.unsafe(
      `insert into clients (tenant_id, name, phone_e164 ${extra ? ", " + extra.split("=")[0] : ""}) values ($1,$2,$3 ${extra ? ", " + extra.split("=")[1] : ""}) returning id`,
      [tenant, name, phone],
    );
    const [svc] = await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${tenant}, 'Limpeza', 60, 10000) returning id`;
    const [p] = await admin`insert into client_packages (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, expires_on)
      values (${tenant}, ${cli.id}, 'Limpeza de pele', ${svc.id}, ${[svc.id]}::uuid[], 6, 60000, ${soldOn}, ${expiresOn}) returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, client_package_id, kind, sessions) values (${tenant}, ${cli.id}, ${p.id}, 'session_grant', 6)`;
    return p.id as string;
  }

  beforeAll(async () => {
    ({ runPackageNudges } = await import("@/features/wallet/package-nudge"));
    admin = postgres(url!, { max: 1 });
    [{ id: On }] = await admin`insert into tenants (name, whatsapp_instance, package_nudge_on) values ('Estúdio Pacote', 'pnudge-on', true) returning id`;
    [{ id: Off }] = await admin`insert into tenants (name, whatsapp_instance, package_nudge_on) values ('Estúdio Pacote Off', 'pnudge-off', false) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${On}, ${Off})`;
    await admin.end();
  });

  it("avisa 1 (parada há 30+ dias), SAIR e chave desligada não recebem, e rodar 2x não repete", async () => {
    await pkg(On, "Ana Souza", "+5511911000001", "2031-01-10", "2031-09-01");
    await pkg(On, "Bia Sair", "+5511911000002", "2031-01-10", "2031-09-01", "opted_out_at=now()");
    await pkg(On, "Cris Recente", "+5511911000003", "2031-02-25", "2031-09-01");
    await pkg(Off, "Dani Desligado", "+5511911000004", "2031-01-10", "2031-09-01");

    const r = await runPackageNudges(portFor, NOW);
    expect(r).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(sent).toEqual([
      "+5511911000001|Ana, você ainda tem 6 sessões de Limpeza de pele com a gente, válidas até 01/09. Quer marcar? 💜",
    ]);
    // Modelo "pacote": nome, serviço (nome do pacote) e sessões
    expect(port.notices).toEqual([
      { kind: "pacote", vars: { nome: "Ana", servico: "Limpeza de pele", sessoes: "6 sessões" }, text: expect.any(String) },
    ]);
    const msgs = await admin`select kind, direction from messages where tenant_id = ${On}`;
    expect(msgs).toHaveLength(1);

    const again = await runPackageNudges(portFor, new Date(NOW.getTime() + 5 * 60_000));
    expect(again.sent).toBe(0);
    expect(sent).toHaveLength(1);
    expect((await admin`select kind, status from package_nudges where tenant_id = ${On}`).map((x) => `${x.kind}:${x.status}`)).toEqual(["idle:sent"]);
  });

  it("vencendo em até 15 dias vira 'expiring'", async () => {
    sent.length = 0;
    await pkg(On, "Eva Vencendo", "+5511911000005", "2031-02-20", "2031-03-12");
    const r = await runPackageNudges(portFor, NOW);
    expect(r.sent).toBe(1);
    expect(sent[0]).toContain("Eva, você ainda tem 6 sessões");
    expect((await admin`select kind from package_nudges where tenant_id = ${On} order by kind`).map((x) => x.kind)).toEqual(["expiring", "idle"]);
  });
});
