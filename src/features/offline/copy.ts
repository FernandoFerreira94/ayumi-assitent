/**
 * Cópia da agenda de hoje e amanhã neste aparelho. Quem mostra é `public/offline.html` (sem internet o app não
 * carrega): mudou a chave ou o formato aqui, mude lá. Só primeiro nome, serviço e horários.
 */
export const OFFLINE_KEY = "bubbly:agenda-offline";

/** Sobe a cada limpeza: a busca que começou antes dela não regrava a agenda de quem já saiu. */
let cleared = 0;

export function clearOfflineCopy(): void {
  cleared++;
  try {
    localStorage.removeItem(OFFLINE_KEY);
  } catch {
    /* armazenamento bloqueado: não havia cópia */
  }
}

/** Busca e guarda. Sem rede ou com erro do servidor fica a última; sem acesso (401) ou de outra conta, apaga. Nunca lança. */
export async function saveOfflineCopy(owner: string): Promise<void> {
  try {
    const current = localStorage.getItem(OFFLINE_KEY);
    if (current && ownerOf(current) !== owner) clearOfflineCopy();
    const started = cleared;
    const res = await fetch("/api/agenda/copia", { cache: "no-store" });
    if (res.status === 401) return clearOfflineCopy();
    if (!res.ok) return;
    const agenda: unknown = await res.json();
    if (started === cleared) localStorage.setItem(OFFLINE_KEY, JSON.stringify({ owner, agenda }));
  } catch {
    /* sem rede ou sem armazenamento: fica como está */
  }
}

function ownerOf(saved: string): unknown {
  try {
    return JSON.parse(saved)?.owner;
  } catch {
    return null;
  }
}
