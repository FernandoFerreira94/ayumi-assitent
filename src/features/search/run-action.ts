import { openNewAppointment } from "@/features/appointments/QuickBook";
import { openRecentActions } from "@/features/recent-actions/RecentActionsHost";
import type { SearchAction } from "./catalog";

const RUN: Record<SearchAction, () => void> = {
  "novo-agendamento": () => openNewAppointment(),
  "ultimas-acoes": () => openRecentActions(),
};

/** Abre a folha de um resultado da busca que é ação, na lupa em vidro e na de sempre. */
export const runSearchAction = (action: SearchAction) => RUN[action]();
