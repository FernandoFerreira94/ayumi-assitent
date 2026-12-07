/**
 * Situação de uma mensagem enviada, como os tiques do WhatsApp (puro: vale no servidor e na tela).
 * pending = a Evolution aceitou, mas o WhatsApp ainda não confirmou o recebimento (relógio);
 * sent = o WhatsApp recebeu (1 tique); delivered = chegou no celular do cliente (2 tiques);
 * read = o cliente abriu (2 tiques azuis; só se ele deixa a confirmação de leitura ligada); failed = não saiu.
 * null = mensagem de antes do acompanhamento (0089): só sabemos que saiu.
 */
export type Delivery = "pending" | "sent" | "delivered" | "read" | "failed";

const RANK: Record<Exclude<Delivery, "failed">, number> = { pending: 0, sent: 1, delivered: 2, read: 3 };

/** Status da Evolution (texto do evento messages.update ou número do Baileys) para o nosso. */
export function deliveryFromEvolution(status: unknown): Delivery | null {
  const s =
    typeof status === "number" ? ["ERROR", "PENDING", "SERVER_ACK", "DELIVERY_ACK", "READ", "PLAYED"][status] : status;
  switch (typeof s === "string" ? s.toUpperCase() : null) {
    case "ERROR":
      return "failed";
    case "PENDING":
      return "pending";
    case "SERVER_ACK":
      return "sent";
    case "DELIVERY_ACK":
      return "delivered";
    case "READ":
    case "PLAYED":
      return "read";
    default:
      return null;
  }
}

/** Só avança (os avisos chegam fora de ordem): lida nunca volta a entregue; falha só antes de chegar ao celular. */
export function advances(current: Delivery | null, next: Delivery): boolean {
  if (current === next) return false;
  if (next === "failed") return current === null || current === "pending" || current === "sent";
  if (current === "failed") return true;
  return current === null || RANK[next] > RANK[current];
}

export type DeliveryView = {
  /** Texto curto: "Lida", "Entregue", "Enviada, ainda não entregue"... */
  text: string;
  ticks: "clock" | "one" | "two" | "read" | "fail";
  tone: "ok" | "read" | "soft" | "fail";
};

/** Como a tela mostra a situação. */
export function deliveryView(d: Delivery | null): DeliveryView {
  switch (d) {
    case "pending":
      return { text: "Enviando", ticks: "clock", tone: "soft" };
    case "sent":
      return { text: "Enviada, ainda não entregue", ticks: "one", tone: "soft" };
    case "delivered":
      return { text: "Entregue", ticks: "two", tone: "ok" };
    case "read":
      return { text: "Lida", ticks: "read", tone: "read" };
    case "failed":
      return { text: "Não chegou", ticks: "fail", tone: "fail" };
    default:
      return { text: "Enviada", ticks: "one", tone: "ok" };
  }
}

/** Texto de rodapé: "lida" depende do cliente. */
export const READ_RECEIPT_NOTE = "“Lida” só aparece se o cliente deixa a confirmação de leitura ligada no WhatsApp.";
