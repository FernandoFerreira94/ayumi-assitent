/**
 * Passagem entre documentos (login → /entrar → primeiro acesso): o navegador leva o mascote e o fundo de uma página à
 * outra. Só nestas duas páginas; onde não há suporte nada muda, e com "reduzir movimento" fica desligado.
 */
const CSS = `@media (prefers-reduced-motion: no-preference) and (max-width: 1023px) {
  @view-transition { navigation: auto; }
  .pal-mascote { view-transition-name: pal-mascote; }
  .pal-fundo { view-transition-name: pal-fundo; }
  html[data-sweep] :is(.pal-mascote, .pal-fundo) { view-transition-name: none; }
  ::view-transition-group(pal-mascote) { animation-duration: 0.5s; animation-timing-function: cubic-bezier(0.22, 0.8, 0.3, 1); z-index: 1; }
}`;

export function PassagemEntrada() {
  return (
    <style href="passagem-entrada" precedence="default">
      {CSS}
    </style>
  );
}
