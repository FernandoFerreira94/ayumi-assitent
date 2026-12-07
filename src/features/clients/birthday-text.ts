// Textos do aniversário (puros, sem banco): seguros para o navegador.
import type { Gift } from "./birthday-gift-rules";
import type { Birthday } from "./birthday-rules";

/** "05/03" para mostrar e para preencher o campo. */
export const formatBirthday = (b: Birthday): string =>
  `${String(b.day).padStart(2, "0")}/${String(b.month).padStart(2, "0")}`;

/** Primeiro nome ("Ana Souza" → "Ana"). */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? "";

/** Parabéns pronto no campo da conversa; a dona revisa e envia (nada sai sozinho). Com `gift`, avisa do desconto. */
export const congratsText = (name: string, salonName: string, gift?: Gift): string => {
  const base = `Feliz aniversário, ${firstName(name)}! 🎉 Toda a equipe do ${salonName} deseja um dia lindo.`;
  if (!gift) return base;
  const until = `${gift.validUntil.slice(8, 10)}/${gift.validUntil.slice(5, 7)}`;
  return `${base} Como presente, você tem ${gift.pct}% de desconto no próximo serviço até ${until}. É só agendar 💜`;
};
