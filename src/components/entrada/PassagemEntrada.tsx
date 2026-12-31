/**
 * Passagem entre documentos (login → /entrar → primeiro acesso): o navegador leva o mascote de uma página à outra, a
 * folha sobe e o texto antigo desfoca, como numa troca de cena. O fundo fica de fora: é o mesmo nas duas páginas. Só
 * nestas duas; onde não há suporte nada muda, e com "reduzir movimento" fica desligado.
 */
const CSS = `@media (prefers-reduced-motion: no-preference) and (max-width: 1023px) {
  @view-transition { navigation: auto; }
  .pal-mascote { view-transition-name: pal-mascote; }
  .pal-folha { view-transition-name: pal-folha; }
  .pal-camada { view-transition-name: pal-camada; }
  .pal-fantasma .pal-camada, html[data-sweep] :is(.pal-mascote, .pal-folha, .pal-camada) { view-transition-name: none; }
  ::view-transition-group(pal-mascote), ::view-transition-group(pal-folha) { animation-duration: 0.5s; animation-timing-function: cubic-bezier(0.22, 0.8, 0.3, 1); }
  ::view-transition-old(pal-camada) { animation: pal-sai 0.2s ease-in both; }
  ::view-transition-new(pal-camada), ::view-transition-new(pal-folha) { animation: none; }
  ::view-transition-old(pal-folha) { display: none; }
}`;

/** O palco (de verdade ou o de espera) leva este id. */
export const PALCO_ID = "palco";

/**
 * Roda no <head>: a página nova só aparece com o palco já lido, senão o mascote antigo não teria para onde ir e a
 * passagem viraria um esmaecer. Por script porque o React põe este `<link>` no corpo, onde o navegador o ignora.
 * Saindo para outra página (o Painel) a passagem é cancelada aqui: lá ela falharia e viraria erro no Sentry.
 */
export const passagemGate = `try{var r=/^\\/(login|primeiro-acesso)$/;if(r.test(location.pathname)){var l=document.createElement("link");l.rel="expect";l.href="#${PALCO_ID}";l.blocking="render";document.head.appendChild(l);addEventListener("pageswap",function(e){var v=e.viewTransition,a=e.activation;if(!v||a&&a.entry&&r.test(new URL(a.entry.url).pathname))return;[v.ready,v.finished,v.updateCallbackDone].forEach(function(p){p&&p.catch(function(){})});v.skipTransition()})}}catch(e){}`;

export function PassagemEntrada() {
  return (
    <style href="passagem-entrada" precedence="default">
      {CSS}
    </style>
  );
}
