const KEY = "bubbly:busca:recentes";
const MAX = 2;

/** Ids dos últimos resultados abertos, o mais novo primeiro. Storage indisponível ou com lixo vira lista vazia. */
export function readRecent(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((x): x is string => typeof x === "string").slice(0, MAX);
  } catch {
    return [];
  }
}

export function pushRecent(id: string) {
  try {
    const next = [id, ...readRecent().filter((x) => x !== id)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Sem storage (modo privado, cota): a busca funciona igual, só não lembra
  }
}
