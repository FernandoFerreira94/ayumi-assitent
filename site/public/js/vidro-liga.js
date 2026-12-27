/* Liquid Glass do site: ligado para todos; ?vidro=0 desliga neste navegador, ?vidro=1 religa. */
(function () {
  "use strict";
  var PARA_TODOS = true, CHAVE = "bubbly-vidro", pedido = new URLSearchParams(location.search).get("vidro"), liga = PARA_TODOS;
  try {
    if (pedido === "1" || pedido === "0") localStorage.setItem(CHAVE, pedido);
    var guardado = localStorage.getItem(CHAVE);
    if (guardado) liga = guardado === "1";
  } catch (e) {
    if (pedido) liga = pedido === "1";
  }
  if (!liga) return;
  document.documentElement.classList.add("vidro");
  var css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "/css/vidro.css?v=2";
  document.head.appendChild(css);
  // Só há o que desenhar no topo, na abertura, nos planos e nas perguntas
  if (!document.querySelector("#top, #hero .ctas, #planos, .qs")) return;
  // Sem placa de vídeo o motor travaria a página: fica o fundo do CSS
  if (!document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true })) return;
  var js = document.createElement("script");
  js.src = "/js/vidro.js?v=2";
  document.head.appendChild(js);
})();
