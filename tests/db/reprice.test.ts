// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const state = vi.hoisted(() => ({ tenantId: "", sent: [] as string[], windowClosed: false }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: state.tenantId, role: "owner", professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
    sendText: async (to: string, t: string) => {
      // Meta com a janela de 24h fechada: o texto livre é recusado
      if (state.windowClosed) {
        const { MessagingRejectedError } = await import("@/features/messaging/port");
        throw new MessagingRejectedError("window_closed");
      }
      state.sent.push(`${to}|${t}`);
      return { id: `r${state.sent.length}` };
    },
  };
    return {
      ...p,
      sendNotice: async (to: string, n: NoticeLike) => {
        (await import("@/features/messaging/notice")).assertNoticeVars(n);
        notices.push(n);
        return p.sendText(to, n.text);
      },
    };
  },
}));

d("preço novo nos horários já marcados (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, free: string, deposit: string, discount: string;
  let repricePreview: typeof import("@/features/services/reprice").repricePreview;
  let withTenant: typeof import("@/db/client").withTenant;
  let applyServicePrice: typeof import("@/features/services/actions").applyServicePrice;
  const NOW = new Date("2031-03-05T12:00:00Z");

  async function appt(client: string, day: string, extra = "") {
    const [a] = await admin.unsafe(
      `insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, extra_cents ${extra ? ", " + extra.split("=")[0] : ""})
       values ($1, $2, $3, '2031-03-${day}T17:00:00Z', '2031-03-${day}T18:00:00Z', 8500, 500 ${extra ? ", " + extra.split("=")[1] : ""}) returning id`,
      [T, client, S],
    );
    await admin`insert into appointment_services (appointment_id, tenant_id, service_id, position, price_cents, duration_min) values (${a.id}, ${T}, ${S}, 1, 8000, 60)`;
    return a.id as string;
  }

  beforeAll(async () => {
    ({ repricePreview } = await import("@/features/services/reprice"));
    ({ withTenant } = await import("@/db/client"));
    ({ applyServicePrice } = await import("@/features/services/actions"));
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio Preço', 'reprice-x') returning id`;
    state.tenantId = T;
    [{ id: S }] = await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${T}, 'Limpeza de pele', 60, 8000) returning id`;
    const [c1] = await admin`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Ana Souza', '+5511922000001') returning id`;
    const [c2] = await admin`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Bia Sinal', '+5511922000002') returning id`;
    const [c3] = await admin`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Cris Desconto', '+5511922000003') returning id`;
    free = await appt(c1.id, "10");
    deposit = await appt(c2.id, "11", "deposit_requested_cents=2000");
    discount = await appt(c3.id, "12", "discount_cents=500");
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("preview: 1 elegível (com nome) e 2 mantidos", async () => {
    await admin`update services set price_cents = 9000 where id = ${S}`;
    const p = await withTenant(T, (tx) => repricePreview(tx, S, NOW));
    expect(p.eligible.map((e) => e.clientName)).toEqual(["Ana Souza"]);
    expect(p.kept).toBe(2);
  });

  it("aplica só no livre, mantém o extra, e não mexe nos outros; horário que ganhou sinal antes não muda", async () => {
    // Corrida: o horário livre ganha sinal entre o preview e o Confirmar
    await admin`update appointments set deposit_requested_cents = 1000 where id = ${free}`;
    const raced = await applyServicePrice(S, [free, deposit, discount], false);
    expect(raced).toMatchObject({ ok: true, data: { changed: 0, kept: 3, notified: 0 } });
    expect((await admin`select price_cents from appointments where id = ${free}`)[0].price_cents).toBe(8500);

    await admin`update appointments set deposit_requested_cents = null where id = ${free}`;
    const res = await applyServicePrice(S, [free, deposit, discount], false);
    expect(res).toMatchObject({ ok: true, data: { changed: 1, kept: 2, notified: 0 } });
    expect((await admin`select price_cents from appointment_services where appointment_id = ${free}`)[0].price_cents).toBe(9000);
    expect((await admin`select price_cents from appointments where id = ${free}`)[0].price_cents).toBe(9500);
    expect((await admin`select price_cents from appointments where id = ${deposit}`)[0].price_cents).toBe(8500);
    expect(state.sent).toHaveLength(0);
    expect(await admin`select id from messages where tenant_id = ${T}`).toHaveLength(0);
  });

  it("notify:true avisa e grava 1 mensagem", async () => {
    await admin`update services set price_cents = 9500 where id = ${S}`;
    const res = await applyServicePrice(S, [free], true);
    expect(res).toMatchObject({ ok: true, data: { changed: 1, notified: 1 } });
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0]).toContain("Oi, Ana! O valor de Limpeza de pele no seu horário de 10/03 às 14h passou a ser R$ 95.");
    expect(await admin`select id from messages where tenant_id = ${T}`).toHaveLength(1);
  });

  // Review Focus 5: o aviso de preço não tem modelo na Meta; com a janela fechada a cliente não é avisada
  it("janela fechada (sendText recusa window_closed): notified 0 e nenhuma mensagem gravada", async () => {
    await admin`update services set price_cents = 9900 where id = ${S}`;
    const before = (await admin`select id from messages where tenant_id = ${T}`).length;
    const sentBefore = state.sent.length;
    const noticesBefore = notices.length;
    state.windowClosed = true;
    try {
      const res = await applyServicePrice(S, [free], true);
      expect(res).toMatchObject({ ok: true, data: { changed: 1, notified: 0 } });
    } finally {
      state.windowClosed = false;
    }
    expect(state.sent).toHaveLength(sentBefore);
    expect(notices).toHaveLength(noticesBefore); // continua em sendText: não vira sendNotice
    expect(await admin`select id from messages where tenant_id = ${T}`).toHaveLength(before);
  });
});
