// Última consulta ao Mercado Pago por cobrança (por instância): a tela pergunta a cada 5 s, a API no máximo a cada 15 s
const lastAsk = new Map<string, number>();
export const ASK_EVERY_MS = 15_000;

export function mayAskProvider(key: string, now: Date): boolean {
  if (now.getTime() - (lastAsk.get(key) ?? 0) < ASK_EVERY_MS) return false;
  if (lastAsk.size > 5_000) lastAsk.clear();
  lastAsk.set(key, now.getTime());
  return true;
}
