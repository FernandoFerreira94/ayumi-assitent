/** Peça de vidro que o CSS vai mover ou esticar: o motor acompanha quadro a quadro até ela parar. */
export function seguirVidro(el: Element | null) {
  if (!el) return;
  void import("./vidro-motor").then((m) => m.followGlass(el));
}
