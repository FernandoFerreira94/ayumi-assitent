import type { ModelRequest, ModelResponse } from "@/features/ai/haiku";
import { e2eFakeWhatsappFile } from "@/features/public-booking/e2e-fake";

/** Haiku falso do e2e, sem rede. Mesmas travas do WhatsApp falso: em produção devolve null. */
export function conversaFakeModel(): ((req: ModelRequest) => Promise<ModelResponse>) | null {
  if (!e2eFakeWhatsappFile()) return null;
  return async (req) => {
    const t = String(req.messages.at(-1)?.content ?? "").toLowerCase();
    const r = t.includes("cansada")
      ? { intencao: "papo", cliente: "", reacao: "Dia puxado, né? Respira um pouco que eu te ajudo por aqui." }
      : { intencao: "fora", cliente: "", reacao: "" };
    return { content: [{ type: "text", text: JSON.stringify(r) }], usage: { input_tokens: 1, output_tokens: 1 } };
  };
}
