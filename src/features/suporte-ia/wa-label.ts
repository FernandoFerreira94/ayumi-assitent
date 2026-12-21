import type { WaState } from "@/features/messaging/evolution-admin";

/** Texto e tom da situação do número de suporte. Fica fora de `connection.ts` para o cartão (cliente) poder importar. */
export function supportWaLabel(state: WaState | "missing"): { text: string; tone: "ok" | "wait" | "off" } {
  switch (state) {
    case "open":
      return { text: "Conectado", tone: "ok" };
    case "connecting":
      return { text: "Aguardando o código", tone: "wait" };
    case "missing":
      return { text: "Falta configurar a Evolution no servidor", tone: "off" };
    default:
      return { text: "Desconectado", tone: "off" };
  }
}
