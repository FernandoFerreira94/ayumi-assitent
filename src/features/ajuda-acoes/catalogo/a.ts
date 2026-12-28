import type { Ajuda } from "../tipos";

export const a = (id: string, titulo: string, texto: string, ...rotulos: string[]): Ajuda => ({ id, titulo, texto, rotulos });
