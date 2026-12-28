// Jeito de falar da Bubbly (puro, usado na tela e no pedido ao modelo). Muda o tom, nunca o que ela pode fazer.
export const TONES = ["acolhedora", "delicada", "animada", "direta", "formal"] as const;
export type Tone = (typeof TONES)[number];
export const EMOJIS = ["nenhum", "poucos", "bastante"] as const;
export type Emoji = (typeof EMOJIS)[number];
export type Voice = { tone: Tone; emoji: Emoji };
export const DEFAULT_VOICE: Voice = { tone: "acolhedora", emoji: "poucos" };

export const TONE_LABEL: Record<Tone, string> = { acolhedora: "Acolhedora", delicada: "Delicada", animada: "Animada", direta: "Direta", formal: "Formal" };
export const EMOJI_LABEL: Record<Emoji, string> = { nenhum: "Nenhum", poucos: "Poucos", bastante: "Bastante" };

const TONE_PROMPT: Record<Tone, string> = {
  acolhedora: "acolhedor, gentil e simples",
  delicada: "delicado e atencioso, palavras suaves, sempre profissional, sem apelidos nem diminutivos",
  animada: "animado e positivo, frases vivas",
  direta: "direto e educado, o mínimo de palavras",
  formal: "formal, trate por senhor ou senhora, sem gírias",
};
const EMOJI_PROMPT: Record<Emoji, string> = {
  nenhum: "Sem emojis.",
  poucos: "No máximo 1 emoji por mensagem, e nem em toda mensagem.",
  bastante: "Use 2 ou 3 emojis por mensagem. Nenhum em reclamação ou saúde.",
};
export const voiceLine = (v: Voice) => `Jeito de falar: ${TONE_PROMPT[v.tone]}. ${EMOJI_PROMPT[v.emoji]}`;

const SAMPLE: Record<Tone, string> = {
  acolhedora: "Claro! Tenho quarta às 9h ou às 10h. Qual fica melhor para você?",
  delicada: "Claro, com prazer. Posso reservar quarta às 9h ou às 10h. Qual horário fica melhor para você?",
  animada: "Oba! Quarta tem 9h ou 10h. Qual vai ser?",
  direta: "Quarta: 9h ou 10h. Qual?",
  formal: "Pois não. Há horário na quarta às 9h ou às 10h. Qual o senhor ou a senhora prefere?",
};
const SUFFIX: Record<Emoji, string> = { nenhum: "", poucos: " 😊", bastante: " 🥰✨💜" };
/** Frase de exemplo da tela: não chama o modelo. */
export const preview = (v: Voice) => SAMPLE[v.tone] + SUFFIX[v.emoji];
