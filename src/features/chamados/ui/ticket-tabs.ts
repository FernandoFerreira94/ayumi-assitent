import type { AdminTab } from "../admin";

export const TABS: { tab: AdminTab; label: string; empty: string }[] = [
  { tab: "voce", label: "Precisa de você", empty: "Nenhum chamado esperando você." },
  { tab: "cliente", label: "Com o cliente", empty: "Nenhum chamado esperando o cliente." },
  { tab: "resolvidos", label: "Resolvidos", empty: "Nenhum chamado resolvido ainda." },
];

/** Endereço da fila, com a aba e (opcional) a folha de um chamado aberta. */
export function ticketsHref(tab: AdminTab, number?: number): string {
  const query = new URLSearchParams();
  if (tab !== "voce") query.set("aba", tab);
  if (number) query.set("chamado", String(number));
  return `/admin/suporte${query.size ? `?${query}` : ""}`;
}
