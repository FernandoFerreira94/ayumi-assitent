import { notify } from "@/components/feedback/toast";

async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    notify.success("Link copiado");
  } catch {
    notify.error("CLIPBOARD");
  }
}

/** Abre a folha de compartilhar do aparelho; onde não existe, copia o link. */
export async function shareLink(title: string, url: string) {
  if (typeof navigator.share !== "function") return copy(url);
  try {
    await navigator.share({ title, url });
  } catch (e) {
    // Fechar a folha de compartilhar não é erro
    if (!(e instanceof DOMException && e.name === "AbortError")) await copy(url);
  }
}
