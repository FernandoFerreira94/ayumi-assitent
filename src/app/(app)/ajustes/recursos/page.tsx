import { redirect } from "next/navigation";
import { withQuery } from "@/lib/query";

/** Link antigo de Ajustes > Recursos: vai direto para as regras em Equipe, com a mesma query. */
export default async function AjustesRecursosMovido({ searchParams }: PageProps<"/ajustes/recursos">) {
  redirect(withQuery("/equipe", { regras: "1", ...(await searchParams) }));
}
