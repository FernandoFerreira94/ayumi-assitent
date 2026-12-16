import { permanentRedirect } from "next/navigation";
import { withQuery } from "@/lib/query";

/** Link antigo (passo a passo, avisos, favoritos): Recursos saiu de Ajustes para `/recursos`, com a mesma query. */
export default async function AjustesRecursosMovido({ searchParams }: PageProps<"/ajustes/recursos">) {
  permanentRedirect(withQuery("/recursos", await searchParams));
}
