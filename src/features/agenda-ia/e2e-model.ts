import type { ModelRequest, ModelResponse } from "@/features/ai/haiku";
import { e2eFakeWhatsappFile } from "@/features/public-booking/e2e-fake";

/**
 * Modelo falso do e2e: propõe o primeiro serviço no dia e hora escritos na mensagem ("2030-05-15 10:00"). Só existe com
 * todas as travas do WhatsApp falso (Playwright e Postgres local `_test`); em produção devolve null.
 */
export function e2eFakeModel(): ((req: ModelRequest) => Promise<ModelResponse>) | null {
  if (!e2eFakeWhatsappFile()) return null;
  return async (req) => {
    const last = req.messages.at(-1)?.content;
    const found = typeof last === "string" ? /(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/.exec(last) : null;
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (!found) return { content: [{ type: "text", text: JSON.stringify({ kind: "reply", text: "Para que dia você quer?" }) }], usage };
    return {
      content: [{ type: "tool_use", id: "e2e", name: "propor_agendamento", input: { servicos: [1], data: found[1], hora: found[2], nome: "Teste" } }],
      usage,
    };
  };
}
