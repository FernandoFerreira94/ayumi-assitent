import type { IconName, Tint } from "@/components/ui/Icon";
import type { Ajuda } from "../tipos";

export const a = (id: string, icone: IconName, cor: Tint, titulo: string, texto: string, ...rotulos: string[]): Ajuda => ({
  id,
  icone,
  cor,
  titulo,
  texto,
  rotulos,
});
