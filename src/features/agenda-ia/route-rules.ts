// Regra pura: esta mensagem recebida vai para a IA ou segue como hoje?
import type { Intent } from "@/features/messaging/replies";
import type { Levels } from "./config-rules";

export function agentTakes(i: {
  on: boolean;
  known: boolean;
  guestsOn: boolean;
  step: "loose" | "reply";
  intent: Intent | null;
  hasTarget: boolean;
  followUp: boolean;
  ambiguous: boolean;
  levels: Levels;
}): boolean {
  if (!i.on || (!i.known && !i.guestsOn) || i.followUp || i.ambiguous) return false;
  // Confirmar presença continua como hoje
  if (i.intent === "confirm") return false;
  if (i.intent === "reschedule") return i.levels.reschedule !== "off";
  if (i.intent === "cancel") return i.levels.cancel !== "off";
  return !i.hasTarget;
}
