import { connection } from "next/server";
import { handleWidget } from "@/features/widget/server";

/** Widget Android: agenda de hoje e amanhã. Só leitura, chave Bearer com escopo `widget`. */
export async function GET(req: Request) {
  await connection();
  return handleWidget(req);
}
