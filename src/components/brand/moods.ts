import type { MascotMood } from "./Mascot";

/** Os cinco tipos de retorno do app (toast, telas de erro, agendando, sem internet). */
export type FeedbackKind = "success" | "error" | "warning" | "info" | "loading";

/** O tipo do aviso, mais o que aconteceu quando isso muda a cara (dinheiro que entrou, horário cancelado). */
export type FeedbackMood = FeedbackKind | "recebeu" | "cancelou";

/**
 * Registro único: tipo de retorno → expressão do mascote. Vale para todos os mascotes (os de rosto próprio desenham as mesmas expressões),
 * então trocar o tema em Meu perfil troca o corpo e as cores, e a expressão continua dizendo o que aconteceu.
 */
export const FEEDBACK_MOOD: Record<FeedbackMood, MascotMood> = {
  success: "happy",
  error: "sad",
  warning: "alert",
  info: "neutral",
  loading: "thinking",
  recebeu: "estrela",
  cancelou: "worried",
};
