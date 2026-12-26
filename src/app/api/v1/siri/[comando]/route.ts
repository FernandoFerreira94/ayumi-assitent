import { connection } from "next/server";
import { handleSiri } from "@/features/siri/server";

/** Comandos de voz da Siri (app do iPhone). Só leitura, chave Bearer com escopo `siri`. */
export async function GET(req: Request, { params }: { params: Promise<{ comando: string }> }) {
  await connection();
  return handleSiri(req, (await params).comando);
}
