// `messageFor` no idioma da página, para o que não é componente.
import type { ErrorCode } from "@/lib/errors";
import { agora } from "./agora";

export function errorNow(code: ErrorCode | undefined) {
  const t = agora("erros");
  const key = code ?? "UNKNOWN";
  return t(t.has?.(key) === false ? "UNKNOWN" : key);
}
