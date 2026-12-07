// Textos do aniversário (puros, sem banco): seguros para o navegador.
import type { Birthday } from "./birthday-rules";

/** "05/03" para mostrar e para preencher o campo. */
export const formatBirthday = (b: Birthday): string =>
  `${String(b.day).padStart(2, "0")}/${String(b.month).padStart(2, "0")}`;

/** Primeiro nome ("Ana Souza" → "Ana"). */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? "";

/** Parabéns pronto no campo da conversa; a dona revisa e envia (nada sai sozinho). */
export const congratsText = (name: string, salonName: string): string =>
  `Feliz aniversário, ${firstName(name)}! 🎉 Toda a equipe do ${salonName} deseja um dia lindo.`;
