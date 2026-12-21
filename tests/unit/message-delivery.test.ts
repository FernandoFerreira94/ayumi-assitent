import { describe, expect, it } from "vitest";
import { advances, deliveryFromEvolution, deliveryView } from "@/features/messaging/delivery-state";
import { parseDeliveryUpdate, sentAt, lastPayLink } from "@/features/messaging/delivery";
import { summary } from "@/features/messaging/ClientMessagesSheet";
import type { AppointmentMessages } from "@/features/messaging/appointment-messages";

describe("tiques da mensagem (situação no WhatsApp)", () => {
  it("traduz o status da Evolution (texto e número do Baileys)", () => {
    expect(deliveryFromEvolution("SERVER_ACK")).toBe("sent");
    expect(deliveryFromEvolution("DELIVERY_ACK")).toBe("delivered");
    expect(deliveryFromEvolution("READ")).toBe("read");
    expect(deliveryFromEvolution("PLAYED")).toBe("read");
    expect(deliveryFromEvolution("ERROR")).toBe("failed");
    expect(deliveryFromEvolution(3)).toBe("delivered");
    expect(deliveryFromEvolution("DELETED")).toBeNull();
  });

  it("só avança: lida não volta a entregue; falha só antes de chegar", () => {
    expect(advances("pending", "sent")).toBe(true);
    expect(advances("sent", "read")).toBe(true);
    expect(advances("read", "delivered")).toBe(false);
    expect(advances("delivered", "delivered")).toBe(false);
    expect(advances("sent", "failed")).toBe(true);
    expect(advances("delivered", "failed")).toBe(false);
  });

  it("enviada sem confirmação de entrega diz que ainda não chegou (celular sem internet)", () => {
    expect(deliveryView("sent")).toMatchObject({ text: "Enviada, ainda não entregue", ticks: "one" });
    expect(deliveryView("read")).toMatchObject({ text: "Lida", ticks: "read" });
    expect(deliveryView(null).text).toBe("Enviada");
  });

  it("lê o messages.update da Evolution 2.3 e ignora o que não é nosso", () => {
    const body = (data: object) => ({ event: "messages.update", instance: "studio-x", data });
    expect(parseDeliveryUpdate(body({ keyId: "ABC", fromMe: true, status: "DELIVERY_ACK" }), "t-1")).toEqual([
      { tenantId: "t-1", externalId: "ABC", delivery: "delivered" },
    ]);
    expect(parseDeliveryUpdate(body({ keyId: "ABC", fromMe: false, status: "READ" }), "t-1")).toEqual([]);
    expect(parseDeliveryUpdate(body({ keyId: "ABC", fromMe: true, status: "DELETED" }), "t-1")).toEqual([]);
    expect(parseDeliveryUpdate({ event: "messages.upsert", instance: "studio-x", data: {} }, "t-1")).toBeNull();
  });

  it("acha a mensagem do envio marcado e o último link de pagamento", () => {
    const t0 = new Date("2026-12-03T23:18:00Z");
    const list = [
      { createdAt: t0, delivery: "read", isPayLink: true },
      { createdAt: new Date(t0.getTime() + 60_000), delivery: "sent", isPayLink: false },
      { createdAt: new Date(t0.getTime() + 120_000), delivery: "delivered", isPayLink: true },
    ];
    expect(sentAt(list, t0)?.delivery).toBe("read");
    expect(sentAt(list, new Date(t0.getTime() + 60_000))?.delivery).toBe("sent");
    expect(sentAt(list, null)).toBeNull();
    expect(lastPayLink(list)?.delivery).toBe("delivered");
  });
});

describe("resumo da linha Mensagens ao cliente", () => {
  const base: AppointmentMessages = {
    client: "Ana",
    whatsapp: "open" as AppointmentMessages["whatsapp"],
    optedOut: false,
    pixKey: true,
    request: null,
    booking: { sentLabel: "hoje às 20:18", delivery: "sent", retryLabel: null, preview: null },
    confirm: { confirmed: false, sentLabel: null, delivery: null, autoLabel: "06/12 às 10:30", preview: "", deposit: null },
    balance: null,
  };
  it("mostra a situação real do agendamento", () => {
    expect(summary(base)).toEqual({
      text: "Agendamento enviado, ainda não entregue · confirmação 06/12 às 10:30",
      warn: false,
      ticks: "one",
    });
  });
  it("confirmação lida fica com os tiques azuis", () => {
    const s = summary({
      ...base,
      booking: { ...base.booking, delivery: "delivered" },
      confirm: { ...base.confirm, sentLabel: "hoje às 21:00", delivery: "read", autoLabel: null },
    });
    expect(s).toEqual({ text: "Agendamento entregue · confirmação lida", warn: false, ticks: "read" });
  });
  it("sinal pendente: fala da cobrança do sinal, não da confirmação", () => {
    const dep = { cents: 3000, online: true };
    expect(summary({ ...base, confirm: { ...base.confirm, deposit: dep } }).text).toBe(
      "Agendamento enviado, ainda não entregue · cobrança do sinal 06/12 às 10:30",
    );
    expect(summary({ ...base, confirm: { ...base.confirm, deposit: dep, autoLabel: null } })).toMatchObject({
      text: "Agendamento enviado, ainda não entregue · sinal pendente",
      warn: true,
    });
    expect(
      summary({ ...base, confirm: { ...base.confirm, deposit: dep, sentLabel: "hoje", delivery: "read", autoLabel: null } })
        .text,
    ).toBe("Agendamento enviado, ainda não entregue · cobrança do sinal lida");
  });
  it("agendamento que não chegou chama atenção", () => {
    expect(summary({ ...base, booking: { ...base.booking, delivery: "failed" } })).toMatchObject({
      text: "Agendamento não chegou ao cliente",
      warn: true,
    });
  });
});
