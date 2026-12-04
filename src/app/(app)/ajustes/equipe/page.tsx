import { permanentRedirect } from "next/navigation";
import { withQuery } from "@/lib/query";

/** Link antigo (passo a passo, avisos, favoritos): Equipe saiu de Ajustes para `/equipe`, com a mesma query. */
export default async function AjustesEquipeMovido({ searchParams }: PageProps<"/ajustes/equipe">) {
  permanentRedirect(withQuery("/equipe", await searchParams));
}
