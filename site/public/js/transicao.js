/*
 * Troca de página em bolha. Vai no <head> SEM defer: o `pagereveal` da página nova acontece antes dos scripts adiados.
 * Saída: uma bolha nasce no ponto do clique, na cor do mascote de destino, cobre a tela e só então navega.
 * Chegada: a mesma cor abre em círculo a partir do mesmo ponto (view transition entre documentos, css/menu.css).
 * Sem este arquivo, sem suporte ou com reduzir movimento, os links funcionam como sempre.
 */
(function () {
  var CHAVE = "bubbly-bolha";
  var reduz = matchMedia("(prefers-reduced-motion: reduce)");
  var capa = null;
  var prazo = 0;
  var buscadas = {};

  function guardado() {
    try {
      var v = JSON.parse(sessionStorage.getItem(CHAVE));
      sessionStorage.removeItem(CHAVE);
      return v;
    } catch (_) {
      return null; // navegação privada: abre sem o círculo
    }
  }

  function raioAte(x, y) {
    return Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  }

  addEventListener("pagereveal", function (e) {
    var p = guardado();
    // um ponto velho (navegação que falhou) não vale para a próxima página
    if (!e.viewTransition || !p || reduz.matches || Date.now() - p.t > 8000) return;
    var em = " at " + p.x + "px " + p.y + "px)";
    e.viewTransition.ready
      .then(function () {
        document.documentElement.animate(
          { clipPath: ["circle(0px" + em, "circle(" + raioAte(p.x, p.y) + "px" + em] },
          { duration: 600, easing: "cubic-bezier(.5,0,.2,1)", fill: "both", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(function () {}); // transição descartada pelo navegador: a página já está à mostra
  });

  function destino(a) {
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
    var u = new URL(a.href, location.href);
    if (u.origin !== location.origin || u.pathname === location.pathname) return null;
    return u;
  }

  function mascoteDe(el) {
    var m = el.hasAttribute("data-mascot") ? el : el.querySelector("[data-mascot]");
    return m && m.getAttribute("data-mascot");
  }

  /** Mascote da página de destino: o do próprio link ou o de qualquer outro link da página para o mesmo lugar. */
  function mascoteDestino(a, caminho) {
    var k = mascoteDe(a);
    if (k) return k;
    if (caminho === "/") return "bolha";
    var irmaos = document.querySelectorAll('a[href="' + caminho + '"]');
    for (var i = 0; i < irmaos.length; i++) {
      k = mascoteDe(irmaos[i]);
      if (k) return k;
    }
    return null;
  }

  function corDe(mascote) {
    var el = document.documentElement;
    if (mascote) {
      el = document.createElement("i");
      el.setAttribute("data-mascot", mascote);
      el.hidden = true;
      document.body.appendChild(el);
    }
    // a Bolha não define --primary (usa o padrão do site, que num tema vermelho viria herdado errado)
    var cor = getComputedStyle(el).getPropertyValue(mascote === "bolha" ? "--m-rim-0" : "--primary").trim();
    if (mascote) el.remove();
    return cor || "#6d4aff";
  }

  function limpar() {
    clearTimeout(prazo);
    if (capa) capa.remove();
    capa = null;
  }

  function soprar(x, y, cor, url) {
    var r = raioAte(x, y) + 4;
    capa = document.createElement("div");
    capa.setAttribute("aria-hidden", "true");
    capa.className = "bolha-capa";
    capa.style.cssText =
      "position:fixed;z-index:2147483647;left:" + (x - r) + "px;top:" + (y - r) + "px;width:" + 2 * r + "px;height:" + 2 * r +
      "px;border-radius:50%;will-change:transform;background:" + cor;
    var brilho = document.createElement("i");
    brilho.style.cssText =
      "position:absolute;inset:0;border-radius:50%;background:" +
      "radial-gradient(circle at 33% 27%,#fff 0 6%,rgba(255,255,255,0) 13%)," +
      "radial-gradient(circle at 68% 76%,rgba(255,255,255,.5) 0 3%,rgba(255,255,255,0) 9%)," +
      "radial-gradient(circle at 42% 36%,rgba(255,255,255,.34),rgba(255,255,255,0) 46%)," +
      "radial-gradient(closest-side,rgba(255,255,255,0) 68%,rgba(255,255,255,.72) 96%,rgba(255,255,255,.2))";
    capa.appendChild(brilho);
    document.body.appendChild(capa);
    var de = "scale(" + 14 / r + ")";
    brilho.animate([{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0, offset: 0.85 }, { opacity: 0 }], { duration: 520, fill: "both" });
    capa.animate(
      [
        { transform: de, easing: "cubic-bezier(.2,.8,.4,1)" },
        { transform: "scale(" + Math.min(0.4, 58 / r) + ")", offset: 0.34, easing: "cubic-bezier(.55,0,.3,1)" },
        { transform: "scale(1)" },
      ],
      { duration: 520, fill: "both" },
    ).onfinish = function () {
      try {
        sessionStorage.setItem(CHAVE, JSON.stringify({ x: x, y: y, t: Date.now() }));
      } catch (_) {
        /* navegação privada */
      }
      // um quadro a mais: a foto que a transição tira da página antiga precisa estar toda coberta
      requestAnimationFrame(function () {
        location.href = url;
      });
    };
    prazo = setTimeout(limpar, 4000); // a navegação não aconteceu: devolve a página
  }

  document.addEventListener("click", function (e) {
    if (reduz.matches || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    var u = destino(a);
    if (!u || !document.body.animate) return;
    e.preventDefault();
    if (capa) return; // clique duplo
    var x = e.clientX;
    var y = e.clientY;
    if (!e.detail) {
      // teclado: nasce no meio do link
      var b = a.getBoundingClientRect();
      x = b.left + b.width / 2;
      y = b.top + b.height / 2;
    }
    soprar(Math.round(x), Math.round(y), corDe(mascoteDestino(a, u.pathname)), u.href);
  });

  // Com o mouse ou o foco num mascote, a página dele já vem vindo.
  function adiantar(e) {
    var a = e.target.closest && e.target.closest("a[href]");
    var u = destino(a);
    if (!u || buscadas[u.pathname] || !mascoteDe(a)) return;
    buscadas[u.pathname] = true;
    var l = document.createElement("link");
    l.rel = "prefetch";
    l.href = u.pathname;
    document.head.appendChild(l);
  }
  document.addEventListener("pointerover", adiantar, { passive: true });
  document.addEventListener("focusin", adiantar);

  // Voltou pelo histórico (página congelada do cache, ainda com a bolha em cima).
  addEventListener("pageshow", function (e) {
    if (e.persisted) limpar();
  });
})();
