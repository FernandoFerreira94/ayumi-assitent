// Tipos e regras puras do agente que investiga os chamados.
import type { TicketReason } from "../rules";

export type RunResult = "resolvido" | "falta_dado" | "nada_errado" | "defeito" | "so_equipe";
/** Lista fechada de consertos: o modelo escolhe só o nome. */
export type Fix = "reenviar_confirmacoes" | "link_senha";
export type TicketFacts = {
  id: string;
  number: number;
  tenantId: string | null;
  phone: string | null;
  openedBy: string | null;
  source: "whatsapp" | "app";
  reason: TicketReason | null;
  title: string;
};
