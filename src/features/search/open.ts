export const OPEN_SEARCH_EVENT = "bubbly:busca";

/** Abre a busca de onde for (lupa do topo, campo do menu lateral, Ctrl+K). O SearchHost escuta. */
export function openSearch() {
  window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
}
