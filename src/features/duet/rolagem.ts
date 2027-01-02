/** `y` = de onde a rolagem virou pela última vez. */
export type Encolhe = { y: number; mini: boolean };

const DESCE = 24;
const SOBE = 16;
/** Tão perto do topo que a aba fica sempre com a barra inteira. */
const TOPO = 24;

/** Descer recolhe a barra, subir um pouco devolve. Tela de dentro já nasce recolhida e não abre só por estar no topo. */
export function encolhe(s: Encolhe, y: number, raiz: boolean): Encolhe {
  if (raiz && y < TOPO) return { y, mini: false };
  if (s.mini) return y >= s.y ? { y, mini: true } : s.y - y > SOBE ? { y, mini: false } : s;
  return y <= s.y ? { y, mini: false } : y - s.y > DESCE ? { y, mini: true } : s;
}
