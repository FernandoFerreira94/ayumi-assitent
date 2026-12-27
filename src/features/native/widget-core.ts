import type { ActionResult } from "@/lib/errors";

export type WidgetPlugin = {
  status(): Promise<{ owner: string | null }>;
  link(o: { token: string; owner: string; baseUrl: string }): Promise<void>;
  /** Sem nada ligado o nativo devolve `{}`: o token vem `undefined`, tratado como null. */
  unlink(): Promise<{ token?: string | null }>;
};

/** Ligado enquanto a conta está saindo: uma sincronia em andamento não pode religar o aparelho que acabou de desligar. */
let leaving = false;
export function setLeaving(value: boolean): void {
  leaving = value;
}

/**
 * Deixa o aparelho ligado à conta atual. Mesmo `owner`: nada. Outro `owner`: desliga antes de emitir, então se a
 * emissão falhar o widget fica desligado (nunca mostra a agenda da conta anterior). Nunca lança.
 */
export async function syncWidget(
  p: WidgetPlugin,
  owner: string,
  baseUrl: string,
  issue: () => Promise<ActionResult<{ token: string }>>,
): Promise<void> {
  try {
    const current = (await p.status()).owner ?? null;
    if (current === owner) return;
    if (current !== null) await p.unlink();
    if (leaving) return;
    const res = await issue();
    // A conta pode ter começado a sair enquanto a chave era emitida
    if (!res.ok || leaving) return;
    await p.link({ token: res.data.token, owner, baseUrl });
  } catch {
    /* sem o plugin ou sem rede: o widget só fica como está (ou desligado) */
  }
}
