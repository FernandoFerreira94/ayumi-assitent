// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({ texts: [] as string[], fail: false }));
const pushed = vi.hoisted(() => ({ payloads: [] as { title: string; body: string; url: string }[], fail: false }));
vi.mock("@/features/messaging/evolution", () => {
  const sendText = async (_to: string, text: string) => {
    if (sent.fail) throw new Error("rede");
    sent.texts.push(text);
    return { id: "m1" };
  };
  // Aviso com modelo sai como o texto pronto, igual à Evolution
  return { messagingForInstance: () => ({ sendText, sendNotice: (to: string, n: { text: string }) => sendText(to, n.text) }) };
});
const synced = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("@/features/google/server", () => ({
  syncAppointmentSafe: async (_t: string, id: string) => {
    synced.ids.push(id);
    return "synced";
  },
}));
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => ({ send: async () => {} }) }));
vi.mock("@/features/push/core", () => ({
  sendToAll: async (_tx: unknown, _port: unknown, payload: { title: string; body: string; url: string }) => {
    if (pushed.fail) throw new Error("push fora");
    pushed.payloads.push(payload);
    return { sent: 1, removed: 0, failed: 0 };
  },
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00");

d("agendamento online: avisos depois de gravar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, optedOut: string;
  let notifyBooked: typeof import("@/features/public-booking/book").notifyBooked;
  const appt = async (client: string) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,booked_via)
        values (${T}, ${client}, ${S}, '2030-05-16 14:00-03', '2030-05-16 15:00-03', 12000, 'confirmed', 'public') returning id`
    )[0].id as string;

  beforeAll(async () => {
    ({ notifyBooked } = await import("@/features/public-booking/book"));
    admin = postgres(url!, { max: 1 });
    await admin`delete from tenants`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance) values ('Studio Ana', 'inst-a') returning id`;
    [{ id: S }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Limpeza',60,12000) returning id`;
    [{ id: C }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511911110001') returning id`;
    [{ id: optedOut }] =
      await admin`insert into clients (tenant_id,name,phone_e164,opted_out_at) values (${T},'Bia Sair','+5511911110002', now()) returning id`;
  });
  beforeEach(async () => {
    sent.texts.length = 0;
    sent.fail = false;
    pushed.payloads.length = 0;
    pushed.fail = false;
    synced.ids.length = 0;
    await admin`delete from appointments`;
  });
  afterAll(async () => admin.end());

  it("cliente com SAIR não recebe a confirmação, mas a dona recebe o push", async () => {
    await notifyBooked(T, await appt(optedOut), NOW);
    expect(sent.texts).toHaveLength(0);
    expect(pushed.payloads).toHaveLength(1);
  });

  it("cliente comum recebe a confirmação; o push usa o texto do aviso e leva à agenda do dia", async () => {
    await notifyBooked(T, await appt(C), NOW);
    expect(sent.texts).toHaveLength(1);
    expect(pushed.payloads).toEqual([
      expect.objectContaining({ body: "Novo agendamento pelo link: Ana, quinta 14h", url: "/agenda?d=2030-05-16" }),
    ]);
  });

  it("o horário vai para o Google Agenda depois do commit (mesmo com envio e push falhando)", async () => {
    const id = await appt(C);
    sent.fail = true;
    pushed.fail = true;
    await notifyBooked(T, id, NOW);
    expect(synced.ids).toEqual([id]);
  });

  it("envio ou push que falham não derrubam nada (e um não impede o outro)", async () => {
    sent.fail = true;
    await expect(notifyBooked(T, await appt(C), NOW)).resolves.toBeUndefined();
    expect(pushed.payloads).toHaveLength(1);
    sent.fail = false;
    pushed.fail = true;
    await admin`delete from appointments`;
    await expect(notifyBooked(T, await appt(C), NOW)).resolves.toBeUndefined();
    expect(sent.texts).toHaveLength(1);
  });
});
