// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";

// Matriz "horário já passou": nenhum envio AUTOMÁTICO sai para atendimento cujo início ficou para trás, seja qual
// for o status e qualquer que seja o marcador pendente (nova tentativa, aviso de remarcação/cancelamento/sinal,
// resposta guardada, 1º aviso, reforço). Cobre atendimento lançado depois, remarcado para o passado, concluído etc.
const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("silêncio automático para horário passado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string;
  let runReminders: typeof import("@/features/reminders/run").runReminders;
  let sendBookingMessage: typeof import("@/features/messaging/booking-send").sendBookingMessage;
  const sent: string[] = [];
  const portFor = async () => (fakePort({
    sendText: async (to: string, t: string) => {
      sent.push(`${to}|${t}`);
      return { id: `m${sent.length}` };
    },
  }));
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

  // Cada atendimento ocupa um horário próprio (o banco barra sobreposição); `n` os afasta 2 h entre si
  let n = 0;
  const STATUSES = ["pending_confirmation", "confirmed", "done", "no_show", "cancelled"] as const;

  /** Atendimento que começou `ago` horas atrás, com TODOS os marcadores de envio pendente já vencidos. */
  const past = async (status: string, ago = 3, over: { reminder?: boolean } = {}) => {
    ago += 2 * n++;
    return (
      await admin`insert into appointments
        (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,
         booking_retry_at,reschedule_notice_at,notified_starts_at,cancel_notice_at,deposit_notice_at,
         pending_reply,reminder_sent_at,deposit_requested_cents)
      values (${T},${C},${S},${at(-ago)},${at(-ago + 1)},10000,${status}::appointment_status,
         ${at(-1)},${at(-1)},${at(-ago - 5)},${at(-1)},${at(-1)},
         '@confirm',${over.reminder ? at(-ago - 6) : null},2000) returning id`
    )[0].id as string;
  };

  beforeAll(async () => {
    ({ runReminders } = await import("@/features/reminders/run"));
    ({ sendBookingMessage } = await import("@/features/messaging/booking-send"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio Passado', 'studio-passado') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Blindagem',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511987654321') returning id`;
  });
  afterAll(async () => admin.end());

  it.each(STATUSES)("rodada do worker não manda nada para atendimento passado (%s)", async (status) => {
    await past(status);
    await past(status, 26, { reminder: true }); // ontem, já com 1º aviso: nem reforço nem lembrete
    sent.length = 0;
    await runReminders(portFor, now);
    expect(sent).toEqual([]);
  });

  it.each(STATUSES)("mensagem de agendamento (criar/editar) não sai para horário passado (%s)", async (status) => {
    const id = await past(status);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("skipped");
    expect(sent).toEqual([]);
  });

  it("horário passado com sinal pedido e nova tentativa vencida também fica em silêncio", async () => {
    const id = await past("pending_confirmation", 1);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now, { onlyDeposit: true })).toBe("skipped");
    await runReminders(portFor, now);
    expect(sent).toEqual([]);
  });
});
