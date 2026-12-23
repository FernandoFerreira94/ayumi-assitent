import { describe, expect, it } from "vitest";
import { clientActions, MAX_CHANGES_PER_HOUR, type ChangeFacts } from "@/features/public-booking/change-rules";

const now = new Date("2030-05-10T12:00:00-03:00");
const inMinutes = (m: number) => new Date(now.getTime() + m * 60_000);

const base: ChangeFacts = {
  status: "confirmed",
  awaitingOwner: false,
  onHold: false,
  cancelAsked: false,
  startsAt: inMinutes(48 * 60),
  noticeHours: 24,
  needsOk: false,
  paidCents: 0,
  depositRequested: false,
  packaged: false,
  serviceCount: 1,
  adjusted: false,
  otherServices: 2,
  hasPhone: true,
};
const w = (f: Partial<ChangeFacts>) => clientActions({ ...base, ...f }, now);
const at = (minutes: number) => w({ startsAt: inMinutes(minutes) });

describe("o que o cliente pode mudar no horário", () => {
  it("com folga no prazo, tudo vale na hora", () => {
    expect(clientActions(base, now)).toEqual({ reschedule: "now", swap: "now", cancel: true });
  });

  it("o prazo de antecedência inclui o limite exato", () => {
    expect(at(24 * 60)).toMatchObject({ reschedule: "now", swap: "now" });
    expect(at(24 * 60 - 1)).toMatchObject({ reschedule: "request", swap: "whatsapp" });
  });

  it("link que exige aprovação transforma a mudança em pedido", () => {
    expect(w({ needsOk: true })).toEqual({ reschedule: "request", swap: "whatsapp", cancel: true });
  });

  it.each<Partial<ChangeFacts>>([
    { paidCents: 1 },
    { depositRequested: true },
    { packaged: true },
    { serviceCount: 2 },
    { adjusted: true },
  ])("com dinheiro ou combinação envolvida, trocar serviço é pelo WhatsApp: %o", (f) => {
    expect(w(f)).toMatchObject({ reschedule: "now", swap: "whatsapp" });
  });

  it("sem telefone ou sem outro serviço, a troca some", () => {
    expect(w({ packaged: true, hasPhone: false }).swap).toBeNull();
    expect(w({ otherServices: 0 }).swap).toBeNull();
  });

  it.each<Partial<ChangeFacts>>([{ awaitingOwner: true }, { onHold: true }])(
    "esperando o salão ou o pagamento, não muda nada: %o",
    (f) => {
      expect(w(f)).toEqual({ reschedule: null, swap: null, cancel: false });
    },
  );

  it("com pedido em aberto, nada vale na hora, e quem pediu cancelamento não pede de novo", () => {
    expect(w({ status: "reschedule_requested" })).toEqual({ reschedule: "request", swap: "whatsapp", cancel: true });
    expect(w({ status: "reschedule_requested", cancelAsked: true }).cancel).toBe(false);
  });

  it("limita as mudanças por hora", () => {
    expect(MAX_CHANGES_PER_HOUR).toBe(5);
  });
});
