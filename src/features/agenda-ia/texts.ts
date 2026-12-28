// Textos que o sistema escreve (spec). O modelo nunca redige confirmação.
import { formatTime } from "@/lib/dates";
import type { PixCharge } from "@/features/public-booking/pay-rules";

export const intro = (salon: string) => `Oi! Sou a Bubbly, assistente virtual de ${salon}.`;
export const callPerson = (salon: string) => `Vou avisar ${salon} para te responder por aqui.`;
export const failure = "Recebi sua mensagem. Já te respondem por aqui.";
export const asked = (salon: string) => `Pedi para ${salon}. Te aviso assim que responderem.`;
export const noAudio = "Ainda não consigo ouvir áudio. Pode me escrever?";
export const taken = "Esse horário acabou de ser preenchido. Quer que eu veja outro?";
export const changed = "Esse valor ou horário mudou. Me diga de novo o dia e a hora que você quer.";
export const gone = "Não consegui fazer essa mudança.";
export const cancelled = (label: string) => `Cancelado: ${label}. Quando quiser marcar de novo, é só chamar.`;
export function payment(payUrl: string | null, pix: PixCharge | null): string {
  if (pix) return `Para guardar o horário, falta o sinal. Pix copia e cola (vale até ${formatTime(new Date(pix.until))}):\n${pix.code}`;
  return `Para guardar o horário, falta o sinal (vale por 30 minutos): ${payUrl}`;
}
