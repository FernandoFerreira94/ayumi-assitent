import { redirect } from "next/navigation";
import { withQuery } from "@/lib/query";

/** Recursos saiu: as regras moram em Equipe (quem não as vê cai na Equipe, ou na agenda). Temporário, para poder voltar. */
export default async function RecursosMovido({ searchParams }: PageProps<"/recursos">) {
  redirect(withQuery("/equipe", { regras: "1", ...(await searchParams) }));
}
