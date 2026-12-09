// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = { sendText: async (...[,]: [string, string]) => ({ id: "tick1" }) };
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
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
  nextSendable: (t: Date) => t,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("tiques das mensagens enviadas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, A: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();
  const upd = (status: string, keyId = "tick1", fromMe = true) => ({
    event: "messages.update",
    instance: "studio-tick",
    data: { keyId, fromMe, status },
  });

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio T', 'studio-tick') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511987650001') returning id`;
    [{ id: A }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},${at(72)},${at(73)},8000,'pending_confirmation') returning id`;
  });
  afterAll(async () => admin.end());

  const state = async () => (await admin`select delivery from messages where external_id = 'tick1'`)[0]?.delivery;

  it("o envio começa 'enviando' e avança com os avisos do WhatsApp, sem voltar atrás", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const { applyDeliveries, parseDeliveryUpdate } = await import("@/features/messaging/delivery");
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    expect(await sendBookingMessage(T, A, now)).toBe("sent");
    expect(await state()).toBe("pending");

    // Celular do cliente sem internet: o WhatsApp recebeu, mas não entregou
    expect(await applyDeliveries(parseDeliveryUpdate(upd("SERVER_ACK"), T)!)).toBe(1);
    const off = await loadAppointmentMessages(T, A, now);
    expect(off.ok && off.data.booking.delivery).toBe("sent");

    await applyDeliveries(parseDeliveryUpdate(upd("READ"), T)!);
    expect(await state()).toBe("read");
    // Entregue atrasado não desfaz o "lida"
    expect(await applyDeliveries(parseDeliveryUpdate(upd("DELIVERY_ACK"), T)!)).toBe(0);
    expect(await state()).toBe("read");
  });

  it("aviso de mensagem que não é nossa espera um instante e desiste sem erro", async () => {
    const { applyDeliveries, parseDeliveryUpdate } = await import("@/features/messaging/delivery");
    const waits: number[] = [];
    const saved = await applyDeliveries(parseDeliveryUpdate(upd("SERVER_ACK", "outra"), T)!, async (ms) => {
      waits.push(ms);
    });
    expect(saved).toBe(0);
    expect(waits).toEqual([1500]);
    // Entregue/lida de mensagem desconhecida nem espera
    await applyDeliveries(parseDeliveryUpdate(upd("READ", "outra"), T)!, async (ms) => {
      waits.push(ms);
    });
    expect(waits).toEqual([1500]);
  });

  it("outro estabelecimento não mexe nas mensagens daqui", async () => {
    const { applyDelivery } = await import("@/features/messaging/delivery");
    expect(await applyDelivery({ tenantId: "00000000-0000-0000-0000-000000000000", externalId: "tick1", delivery: "failed" })).toBe("unknown");
    expect(await state()).toBe("read");
  });
});
