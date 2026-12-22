/*
 * Menu do topo: botões "Para quem" e "O que faz" (painel no computador, tela cheia no celular)
 * e a troca de página em círculo a partir do ponto tocado.
 * Sem este arquivo o HTML continua inteiro e os links de seção do topo seguem funcionando.
 */
(function () {
  var raiz = document.documentElement;
  var topo = document.getElementById("top");
  var pop = document.querySelector(".mn-pop");
  var cheio = document.querySelector(".mn-full");
  var burger = document.querySelector(".mn-burger");
  if (!topo || !pop || !cheio || !burger) return;

  var botoes = [].slice.call(topo.querySelectorAll(".seg-nav .mn-b"));
  var paineis = [].slice.call(pop.querySelectorAll(".mn-pane"));
  var fino = matchMedia("(hover:hover) and (pointer:fine)");
  var celular = matchMedia("(max-width:980px)");
  var reduz = matchMedia("(prefers-reduced-motion: reduce)");
  var aberto = null; // "pro" | "res" | null
  var voltarPara = null;
  var fechaEm = 0;

  raiz.classList.add("mn-on");
  pop.inert = true;
  cheio.inert = true;

  /** O topo some atrás do painel? Em páginas sem o script da home, quem marca "stuck" é este. */
  function rolagem() {
    topo.classList.toggle("stuck", window.scrollY > 60);
  }
  addEventListener("scroll", rolagem, { passive: true });
  rolagem();

  /* ---------- painel (computador) ---------- */

  function abrir(chave, foco) {
    clearTimeout(fechaEm);
    if (celular.matches) return;
    aberto = chave;
    paineis.forEach(function (p) {
      var ligado = p.getAttribute("data-p") === chave;
      p.classList.toggle("on", ligado);
      p.inert = !ligado;
      if (ligado) {
        pop.style.setProperty("--pw", p.offsetWidth + "px");
        pop.style.setProperty("--ph", p.offsetHeight + "px");
      }
    });
    botoes.forEach(function (b) {
      b.setAttribute("aria-expanded", String(b.getAttribute("data-p") === chave));
    });
    pop.inert = false;
    pop.classList.add("on");
    if (foco) {
      var a = pop.querySelector(".mn-pane.on a");
      if (a) a.focus();
    }
  }

  function fecharPainel(devolverFoco) {
    clearTimeout(fechaEm);
    if (!aberto && !pop.classList.contains("on")) return;
    var b = botoes.filter(function (x) {
      return x.getAttribute("data-p") === aberto;
    })[0];
    aberto = null;
    pop.classList.remove("on");
    pop.inert = true;
    botoes.forEach(function (x) {
      x.setAttribute("aria-expanded", "false");
    });
    if (devolverFoco && b) b.focus();
  }

  botoes.forEach(function (b) {
    var chave = b.getAttribute("data-p");
    b.addEventListener("click", function () {
      if (aberto === chave) fecharPainel(false);
      else abrir(chave, false);
    });
    b.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        abrir(chave, true);
      }
    });
    // Com mouse o painel abre ao passar por cima; com toque só no clique.
    b.addEventListener("mouseenter", function () {
      if (fino.matches) abrir(chave, false);
    });
  });
  [topo.querySelector(".seg-nav"), pop].forEach(function (el) {
    el.addEventListener("mouseleave", function () {
      if (!fino.matches) return;
      clearTimeout(fechaEm);
      fechaEm = setTimeout(function () {
        fecharPainel(false);
      }, 220);
    });
    el.addEventListener("mouseenter", function () {
      clearTimeout(fechaEm);
    });
  });
  document.addEventListener("click", function (e) {
    if (aberto && !pop.contains(e.target) && !topo.contains(e.target)) fecharPainel(false);
  });

  /* ---------- tela cheia (celular) ---------- */

  function abrirCheio() {
    voltarPara = document.activeElement;
    cheio.inert = false;
    cheio.classList.add("on");
    burger.setAttribute("aria-expanded", "true");
    raiz.classList.add("mn-lock");
    var x = cheio.querySelector(".mn-x");
    if (x) x.focus({ preventScroll: true });
  }

  function fecharCheio(devolverFoco) {
    if (!cheio.classList.contains("on")) return;
    cheio.classList.remove("on");
    cheio.inert = true;
    burger.setAttribute("aria-expanded", "false");
    raiz.classList.remove("mn-lock");
    if (devolverFoco && voltarPara) voltarPara.focus({ preventScroll: true });
  }

  burger.addEventListener("click", function () {
    if (cheio.classList.contains("on")) fecharCheio(true);
    else abrirCheio();
  });
  cheio.querySelector(".mn-x").addEventListener("click", function () {
    fecharCheio(true);
  });
  // Link para uma seção desta página: fecha e deixa o navegador rolar.
  cheio.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a");
    if (a && a.getAttribute("href").charAt(0) === "#") fecharCheio(false);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    fecharPainel(true);
    fecharCheio(true);
  });

  // Virou o celular ou girou a tela: sobra só o que cabe.
  celular.addEventListener("change", function () {
    fecharPainel(false);
    if (!celular.matches) fecharCheio(false);
  });

  // Voltou pelo histórico (a página pode vir congelada do cache): tudo fechado e a página rola.
  addEventListener("pageshow", function () {
    fecharPainel(false);
    fecharCheio(false);
    raiz.classList.remove("mn-lock");
  });

  /* ---------- troca de página em círculo ---------- */

  var CHAVE = "bubbly-mn-ponto";
  document.addEventListener(
    "click",
    function (e) {
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.target && a.target !== "_self") return;
      var u;
      try {
        u = new URL(a.href, location.href);
      } catch (_) {
        return;
      }
      if (u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
      try {
        sessionStorage.setItem(CHAVE, e.clientX + "," + e.clientY);
      } catch (_) {
        /* navegação privada: abre sem o círculo */
      }
    },
    true,
  );

  addEventListener("pagereveal", function (e) {
    var ponto = null;
    try {
      ponto = sessionStorage.getItem(CHAVE);
      sessionStorage.removeItem(CHAVE);
    } catch (_) {
      return;
    }
    if (!e.viewTransition || !ponto || reduz.matches) return;
    var xy = ponto.split(",").map(Number);
    var raio = Math.hypot(Math.max(xy[0], innerWidth - xy[0]), Math.max(xy[1], innerHeight - xy[1]));
    e.viewTransition.ready.then(function () {
      raiz.animate(
        { clipPath: ["circle(0px at " + xy[0] + "px " + xy[1] + "px)", "circle(" + raio + "px at " + xy[0] + "px " + xy[1] + "px)"] },
        { duration: 650, easing: "cubic-bezier(.22,.8,.3,1)", pseudoElement: "::view-transition-new(root)" },
      );
    });
  });
})();
