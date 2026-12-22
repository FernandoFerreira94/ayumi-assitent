/* Android: Entrar, Testar grátis e Começar grátis vão direto à Play Store.
   Sem JavaScript (ou em outro aparelho) os links seguem para a login, que no Android mostra "Baixe o Bubbly".
   Links de Contratar não têm data-loja: a escolha do plano precisa chegar ao cadastro. */
(function () {
  var ua = navigator.userAgent || "";
  if (!/Android/.test(ua) || /\bBubblyApp\//.test(ua)) return;
  var STORE = "https://play.google.com/store/apps/details?id=br.app.bubbly";
  var links = document.querySelectorAll("a[data-loja]");
  for (var i = 0; i < links.length; i++) {
    links[i].setAttribute("href", STORE);
    links[i].removeAttribute("target");
  }
})();
