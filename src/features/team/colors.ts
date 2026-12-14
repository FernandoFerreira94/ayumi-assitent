import { isServiceColor, type ServiceColor } from "@/features/services/catalog";

// Ordem em que as cores são dadas a quem não escolheu a sua.
const BY_POSITION: ServiceColor[] = ["lav", "rosa", "verde", "azul", "mel", "lilas"];

/** Cor da profissional na agenda: a salva, se válida; senão a da posição dela na equipe. */
export const proColor = (color: string | null, index: number): ServiceColor =>
  isServiceColor(color) ? color : BY_POSITION[index % BY_POSITION.length]!;
