// Regras puras da configuração (sem banco): tipos e validação do que a tela grava.
import { z } from "zod";
import { EMOJIS, TONES } from "./voice";

export const LEVELS = ["auto", "ask", "off"] as const;
export type Level = (typeof LEVELS)[number];
export type Levels = { book: Level; reschedule: Level; cancel: Level };
export const DEFAULT_LEVELS: Levels = { book: "auto", reschedule: "auto", cancel: "ask" };
export const LEVEL_LABEL: Record<Level, string> = { auto: "Sozinha", ask: "Pede ok", off: "Não faz" };
export const RULES_MAX = 1_000;

const level = z.enum(LEVELS);
export const agentPatchSchema = z
  .object({
    enabled: z.boolean(),
    guestsOn: z.boolean(),
    levels: z.object({ book: level, reschedule: level, cancel: level }).partial().strict(),
    rules: z.string().trim().max(RULES_MAX),
    rulesOn: z.boolean(),
    tone: z.enum(TONES),
    emoji: z.enum(EMOJIS),
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0);
export type AgentPatch = z.infer<typeof agentPatchSchema>;
