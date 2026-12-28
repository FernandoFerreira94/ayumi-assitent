import Anthropic from "@anthropic-ai/sdk";

/** Chamada ao Haiku usada pelos agentes (suporte da Bubbly e Agenda automática): 8 s, sem raciocínio. */
export const HAIKU_MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 700;
const TIMEOUT_MS = 8_000;

export type ModelRequest = {
  system: Anthropic.TextBlockParam[];
  messages: Anthropic.MessageParam[];
  tools: Anthropic.Tool[];
  /** Obriga o modelo a chamar uma ferramenta; sem ele, ele escolhe. */
  toolChoice?: Anthropic.ToolChoice;
  /** JSON garantido pela API na resposta final; sem ele, texto livre. */
  format?: Anthropic.JSONOutputFormat;
  /** Teto da resposta; sem ele, `MAX_TOKENS`. */
  maxTokens?: number;
};

type ModelBlock = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };

export type ModelResponse = {
  content: ModelBlock[];
  stop_reason?: string | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
};

/** Preço do Haiku 5.5 em micro-dólares por token (US$/MTok): entrada, leitura e escrita de cache (5 min), saída. */
const PRICE = { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 };

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };

/** Custo das chamadas em micro-dólares. */
export function costOf(usage: Usage): number {
  return Math.round(
    usage.input * PRICE.input + usage.cacheRead * PRICE.cacheRead + usage.cacheWrite * PRICE.cacheWrite + usage.output * PRICE.output,
  );
}

/** `callModel` real: Haiku 5.5, 700 tokens (salvo pedido), 8 s, sem raciocínio (gastaria o limite e cortaria o JSON). */
export function haikuModel(injected?: Pick<Anthropic, "messages">): (req: ModelRequest) => Promise<ModelResponse> {
  let client = injected ?? null;
  return async (req) => {
    if (!client) {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) throw new Error("ANTHROPIC_API_KEY ausente");
      client = new Anthropic({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS });
    }
    const res = await client.messages.create({
      model: HAIKU_MODEL,
      max_tokens: req.maxTokens ?? MAX_TOKENS,
      thinking: { type: "disabled" },
      system: req.system,
      messages: req.messages,
      tools: req.tools,
      ...(req.toolChoice && { tool_choice: req.toolChoice }),
      ...(req.format && { output_config: { format: req.format } }),
    });
    return {
      content: res.content.flatMap((b): ModelBlock[] =>
        b.type === "text" ? [{ type: "text", text: b.text }] : b.type === "tool_use" ? [{ type: "tool_use", id: b.id, name: b.name, input: b.input }] : [],
      ),
      stop_reason: res.stop_reason,
      usage: res.usage,
    };
  };
}
