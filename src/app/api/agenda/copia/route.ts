import { connection } from "next/server";
import { handleAgendaCopy } from "@/features/widget/server";
import { getSession } from "@/lib/session";

/** Hoje e amanhã de quem está logado, para o aparelho guardar e mostrar sem internet. Só leitura. */
export async function GET() {
  await connection();
  return handleAgendaCopy((await getSession())?.user.id ?? null);
}
