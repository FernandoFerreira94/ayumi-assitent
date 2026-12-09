/* Planos: chave Mensal/Anual, carrossel (setas, pontinhos, scroll-snap) e link do "Contratar" com a escolha. */
(function () {
  var s = document.getElementById("planos");
  var g = s && s.querySelector(".pgrid");
  if (!g) return;
  var cards = [].slice.call(g.children);
  var dots = [].slice.call(s.querySelectorAll(".dots button"));
  var tog = [].slice.call(s.querySelectorAll(".tog button"));
  var calm = window.matchMedia("(prefers-reduced-motion:reduce)").matches;
  var period = "m";

  function link(card) {
    var a = card.querySelector("a[data-plan]");
    if (!a || a.hasAttribute("aria-disabled")) return; // "Em breve": sem link
    var ia = card.querySelector("input[data-ia]");
    a.href = a.getAttribute("data-base") + "&plano=" + a.getAttribute("data-plan") +
      "&ia=" + (ia && ia.checked ? 1 : 0) + "&periodo=" + period;
  }
  function links() { cards.forEach(link); }

  tog.forEach(function (b) {
    b.addEventListener("click", function () {
      period = b.getAttribute("data-p");
      s.setAttribute("data-period", period);
      tog.forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
      links();
    });
  });
  cards.forEach(function (c) {
    var ia = c.querySelector("input[data-ia]");
    if (ia) ia.addEventListener("change", function () { link(c); });
  });

  function left(k) { return cards[k].offsetLeft - g.offsetLeft - 20; }
  function current() {
    var best = 0, d = 1e9;
    cards.forEach(function (c, k) {
      var x = Math.abs(left(k) - g.scrollLeft);
      if (x < d) { d = x; best = k; }
    });
    return best;
  }
  function go(k) {
    k = Math.max(0, Math.min(cards.length - 1, k));
    g.scrollTo({ left: left(k), behavior: calm ? "auto" : "smooth" });
  }
  g.addEventListener("scroll", function () {
    var i = current();
    dots.forEach(function (b, k) { b.setAttribute("aria-current", k === i); });
  }, { passive: true });
  dots.forEach(function (b, k) { b.addEventListener("click", function () { go(k); }); });
  [].slice.call(s.querySelectorAll(".arr")).forEach(function (a) {
    a.addEventListener("click", function () { go(current() + +a.getAttribute("data-d")); });
  });

  links();
  // Abre no "Empresa 2 a 3" (o mais escolhido) quando ele está à venda no site; senão no primeiro disponível.
  function onSale(c) { return c && !c.querySelector("a[aria-disabled]"); }
  var open = onSale(cards[1]) ? 1 : Math.max(0, cards.findIndex(onSale));
  g.scrollLeft = left(open);
})();
