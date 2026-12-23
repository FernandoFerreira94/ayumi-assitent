/*
 * Movimento das seções novas (.pg): cenas 3D, o dia que anda para o lado, o comparador, o fecho.
 * A página já é legível sem isto: aqui só se acrescenta. Vem de wire(), three() e tilt() da prancha.
 *   const desliga = ligarPagina(document.body);
 * Só procura dentro de `.pg`. As cenas 3D passam por lugar3d() (js/lugar3d.js), que baixa m3.js sob demanda.
 */
(function () {
  var reduz = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Opções da cena: título do grupo, valores e o escolhido ao abrir (-1: botão único, sem estado).
  var OPT = {
    unhas: ["Cor do esmalte", ["#a3123f", "#7e3a8c", "#e8648c", "#f2b53c", "#1f6f78"], 0],
    cabelo: ["Tom do cabelo", [["#3b2418", "#8a4b2d"], ["#b83a36", "#f29a5b"], ["#b98336", "#f8dc9c"], ["#3a2468", "#a68cff"]], 1],
    cilios: ["Modelo dos cílios", ["Clássico", "Volume", "Gatinho"], 1],
    barbearia: ["Movimento da cadeira", ["Dia normal", "Sexta à noite"], 0],
    estetica: ["", ["Pingar uma gota"], -1],
  };
  // Câmera por cena (as que não estão aqui usam a padrão do motor).
  var VIEW = {
    estetica: { cam: [0, 3.2, 10.2], at: [0, -0.4, 0] },
    equipes: { cam: [0, 0.5, 10.4], at: [0, 0.1, 0] },
    cilios: { cam: [0, 0.2, 9.6] },
  };

  var AFASTA = 1.22;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  function opcoes(e, k, s) {
    var o = OPT[k];
    if (!o) return;
    var cor = k === "unhas" || k === "cabelo";
    var html = '<div class="opts" role="group" aria-label="' + (o[0] || "Cena") + '">';
    o[1].forEach(function (c, i) {
      var estilo = cor ? ' class="c" style="--c:' + (k === "cabelo" ? "linear-gradient(" + c + ")" : c) + '" aria-label="' + o[0] + " " + (i + 1) + '"' : "";
      var press = o[2] < 0 ? "" : ' aria-pressed="' + (i === o[2]) + '"';
      html += "<button type=\"button\"" + estilo + press + ">" + (cor ? "" : c) + "</button>";
    });
    e.parentNode.insertAdjacentHTML("beforeend", html + "</div>");
    var bs = $$(".opts button", e.parentNode);
    bs.forEach(function (b, i) {
      b.onclick = function () {
        if (o[2] >= 0) bs.forEach(function (y, j) { y.setAttribute("aria-pressed", i === j); });
        s.opt(i);
        s.dirty = true;
      };
    });
  }

  window.ligarPagina = function (raiz) {
    var fim = [];
    var secoes = $$(".pg", raiz);
    if (!secoes.length) return function () {};
    function dentro(sel) { return $$(sel, raiz).filter(function (e) { return e.closest(".pg"); }); }

    // Abertura: as palavras do título sobem uma vez.
    var hero = $(".pg.hero", raiz);
    if (hero) hero.classList.add("go");

    // Texto que acende: só apaga depois que o script chegou.
    dentro(".litbox").forEach(function (l) { l.dataset.on = "1"; });

    // Cenas 3D (abertura e cena própria da página).
    dentro("[data-s3]").forEach(function (e) {
      var k = e.dataset.s3;
      var desliga = window.lugar3d && window.lugar3d(e, function (M3) {
        if (!M3.scenes[k]) return null;
        var o = OPT[k];
        var v = Object.assign({ cam: [0, 0.2, 10.2], shadow: 1 }, VIEW[k]);
        // Lugar estreito (celular): a câmera se afasta, para nada da cena encostar na borda.
        if (e.clientWidth < 520) { v.cam = [v.cam[0], v.cam[1], v.cam[2] * AFASTA]; v.shadow = 0; } // sem sombra em lugar pequeno: custa quadros no celular
        var s = M3.slot(e, function (S) { S.cols = o && o[1]; return M3.scenes[k](S); }, v);
        if (s) opcoes(e, k, s);
        return s;
      });
      if (desliga) fim.push(desliga);
    });

    // Retratos (fecho, bolhas): o mascote olha para o ponteiro e pula ao toque.
    dentro("[data-p3]").forEach(function (e) {
      var d = e.dataset, mini = e.classList.contains("mini");
      var desliga = window.lugar3d && window.lugar3d(e, function (M3) {
        var cena = M3.scenes.portrait(d.p3, {
          bubble: d.b, hands: !mini && !d.b && d.p3 !== "polvo",
          s: d.b ? (d.p3 === "polvo" ? 0.74 : 0.86) : 0.74, y: d.b ? (d.p3 === "polvo" ? 0.02 : -0.08) : -0.2, wave: d.w,
        });
        var s = M3.slot(e, cena, { live: !mini, half: 4 } /* um quadro em cada quatro: retrato é pequeno e não precisa de 60 quadros */);
        var a = d.b && e.closest("a");
        if (a && s) { a.addEventListener("pointerenter", s.hover); a.addEventListener("focus", s.hover); }
        return s;
      });
      if (desliga) fim.push(desliga);
    });

    // O dia: anda para o lado enquanto a página rola (só com animation-timeline e sem reduzir movimento).
    dentro(".hs").forEach(function (hs) {
      var interno = $(".hs-in", hs), trilha = $(".track", hs);
      var fixa = CSS.supports("animation-timeline: view()") && !reduz;
      hs.dataset.m = fixa ? "pin" : "native";
      if (fixa) interno.removeAttribute("tabindex");
      function dist() { hs.style.setProperty("--dist", Math.max(0, trilha.scrollWidth - hs.clientWidth) + "px"); }
      dist();
      var ro = new ResizeObserver(dist);
      ro.observe(trilha); ro.observe(hs);
      fim.push(function () { ro.disconnect(); });

      // O mascote acompanha o dia: desliza pela faixa e, em 3D, pula a cada trecho andado.
      var e = $("[data-r3]", hs), vivo = null;
      if (!e) return;
      function posicao() {
        var b = hs.getBoundingClientRect();
        var q = fixa
          ? Math.max(0, Math.min(1, -b.top / Math.max(1, b.height - innerHeight)))
          : interno.scrollLeft / Math.max(1, interno.scrollWidth - hs.clientWidth);
        var w = e.parentNode.clientWidth - e.offsetWidth;
        e.style.transform = "translateX(" + q * w + "px)";
        if (vivo) vivo.roll = (q * w) / (e.offsetWidth * 0.3);
      }
      addEventListener("scroll", posicao, { passive: true });
      interno.addEventListener("scroll", posicao, { passive: true });
      addEventListener("resize", posicao);
      posicao();
      fim.push(function () { removeEventListener("scroll", posicao); removeEventListener("resize", posicao); });
      var desliga = window.lugar3d && window.lugar3d(e, function (M3) {
        vivo = M3.slot(e, M3.scenes.roll(e.dataset.r3));
        posicao();
        return vivo;
      });
      if (desliga) fim.push(desliga);
    });

    // Caderno x Bubbly: vai e volta uma vez sozinho, depois é da pessoa.
    dentro(".cs").forEach(function (c) {
      var r = $("input", c), mexeu = false;
      c.dataset.on = "1";
      function p() { c.style.setProperty("--p", r.value + "%"); }
      r.oninput = function () { mexeu = true; p(); };
      if (reduz || !("IntersectionObserver" in window)) return;
      var io = new IntersectionObserver(function (es) {
        if (!es[0].isIntersecting || mexeu) return;
        io.disconnect();
        var t0 = performance.now();
        (function a(t) {
          if (mexeu) return;
          var q = Math.max(0, Math.min(1, (t - t0) / 1500));
          r.value = 50 + Math.sin(q * Math.PI * 2) * 26 * (1 - q * 0.3);
          p();
          if (q < 1) requestAnimationFrame(a);
        })(t0);
      }, { threshold: 0.6 });
      io.observe(c);
      fim.push(function () { io.disconnect(); });
    });

    // Sanfona das funções.
    var ondas = dentro(".wv");
    ondas.forEach(function (w) {
      var caixa = w.closest(".acc");
      if (caixa) caixa.dataset.on = "1";
      $(".in", w).inert = !w.classList.contains("on");
      $("button", w).onclick = function () {
        ondas.forEach(function (x) {
          var on = x === w;
          x.classList.toggle("on", on);
          $("button", x).setAttribute("aria-expanded", on);
          $(".in", x).inert = !on;
        });
      };
    });

    // Função: a tela do celular fixo troca conforme o passo que está no meio da tela e o aparelho gira um pouco.
    dentro(".passos").forEach(function (caixa) {
      var passos = $$(".stp", caixa), telas = $$(".pin .sc1", caixa), ph = $(".pin .ph", caixa);
      if (!passos.length || !telas.length) return;
      if (!reduz && ph) {
        var gira = function () {
          var b = caixa.getBoundingClientRect();
          var q = Math.max(0, Math.min(1, (innerHeight / 2 - b.top) / b.height)) * passos.length;
          var w = q - Math.floor(q);
          ph.style.transform = "rotateY(" + (-20 + Math.sin(q * Math.PI * 2) * 14) + "deg) rotateX(" + (6 - Math.sin(w * Math.PI) * 6) + "deg)";
        };
        addEventListener("scroll", gira, { passive: true });
        gira();
        fim.push(function () { removeEventListener("scroll", gira); });
      }
      if (!("IntersectionObserver" in window)) return;
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          telas.forEach(function (t, i) { t.classList.toggle("on", i === Number(e.target.dataset.i)); });
        });
      }, { rootMargin: "-49% 0px -49% 0px" });
      passos.forEach(function (x) { io.observe(x); });
      fim.push(function () { io.disconnect(); });
    });

    // Frase do fecho: acende palavra por palavra.
    dentro(".kar").forEach(function (ka) {
      var ws = $$("i", ka);
      ka.dataset.kar = "1";
      if (reduz || !("IntersectionObserver" in window)) { ws.forEach(function (x) { x.classList.add("on"); }); return; }
      var ids = [];
      var io = new IntersectionObserver(function (es) {
        if (!es[0].isIntersecting) return;
        io.disconnect();
        ws.forEach(function (x, i) { ids.push(setTimeout(function () { x.classList.add("on"); }, 250 + i * 230)); });
      }, { threshold: 0.5 });
      io.observe(ka);
      fim.push(function () { io.disconnect(); ids.forEach(clearTimeout); });
    });

    // Cartões inclinam na direção do ponteiro.
    if (!reduz && matchMedia("(hover:hover)").matches) {
      dentro(".mo,.card").forEach(function (c) {
        c.onpointermove = function (e) {
          var b = c.getBoundingClientRect();
          c.style.setProperty("--ry", ((e.clientX - b.left) / b.width - 0.5) * 7 + "deg");
          c.style.setProperty("--rx", (0.5 - (e.clientY - b.top) / b.height) * 6 + "deg");
        };
        c.onpointerleave = function () { c.style.setProperty("--ry", "0deg"); c.style.setProperty("--rx", "0deg"); };
      });
    }

    return function () { fim.forEach(function (f) { f(); }); fim = []; };
  };

  // Quando as fontes carregam o texto muda de largura: os trechos presos do início (GSAP) refazem as contas.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { window.ligarPagina(document.body); });
  else window.ligarPagina(document.body);
})();
