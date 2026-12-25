/** Verde do "confirmado", do fundo para a frente da onda. */
const WAVE = ["#0f7a4f", "#22a56f", "#7fdcb2", "#d6f7e6"];

/**
 * Onda verde que sai do botão e revela a tela nova. Devolve false quando não dá para tocar
 * (movimento reduzido, sem WebGL2 ou navegador antigo): quem chama troca a tela direto.
 */
export async function sweepTo(button: Element | null, change: () => void): Promise<boolean> {
  if (!button) return false;
  try {
    const { sweepFrom, sweepPage } = await import("@/components/liquid-glass/glass-sweep");
    return sweepPage({ ...sweepFrom(button, "center"), colors: WAVE, work: Promise.resolve(), change });
  } catch {
    return false;
  }
}
