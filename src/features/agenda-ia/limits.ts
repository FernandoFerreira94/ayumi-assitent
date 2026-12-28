// Limites da Agenda automática. Os números vêm da spec (docs/superpowers/specs/2026-12-27-agente-ia-individual-design.md).
import { todayStr } from "@/lib/dates";

export const AGENT_LIMITS = {
  conversationsPerMonth: 150,
  conversationHours: 24,
  repliesPerConversation: 5,
  debounceMs: 8_000,
  repliesPerHour: 20,
  readsPerContactPerDay: 30,
  proposalMinutes: 30,
  testsPerDay: 30,
} as const;

/** 1º dia do mês no fuso de São Paulo, `YYYY-MM-DD`. */
export const billingMonth = (now: Date): string => `${todayStr(now).slice(0, 7)}-01`;
