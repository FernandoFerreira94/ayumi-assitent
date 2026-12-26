/*
 * Movimento das seções novas (.pg): cenas 3D, o dia que anda para o lado, o antes e depois, o fecho.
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
  function limita(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function suave(v) { v = limita(v, 0, 1); return v * v * (3 - 2 * v); }

  /*
   * O dia: a rolagem escolhe o cartão (p, de 0 a n-1) e p a persegue com atraso e velocidade máxima. Tudo o que se mexe
   * (trilha, cartão ativo, pontinhos, mascote) sai de p, que é contínuo: o mascote nunca passa por cima de um cartão.
   */
  function fase(m) {
    return m < 720 ? "Manhã · o dia começa" : m < 1110 ? "Tarde · você atende" : m < 1260 ? "Noite · você fecha o dia" : "Noite · a agenda não para";
  }
  /* A hora da vez: o relógio e o céu (js/ceu.js). Tudo sai do minuto, que segue a rolagem. */
  function relogio(hs, cartoes) {
    var hora = $(".relogio b", hs), texto = $(".relogio span", hs), antes = -1;
    var minutos = cartoes.map(function (c) { var h = $("time", c).textContent.split(":"); return +h[0] * 60 + +h[1]; });
    var pinta = window.ceu($(".ceu", hs), {
      sol: function (d) { return [6 + d * 88, 60 - Math.sin(Math.PI * limita(d, 0, 1)) * 28 + Math.max(0, d - 1) * 300]; },
      lua: function (n) { return innerWidth > 860 ? [94 - n * 14, 74 - suave(n) * 52] : [97 - n * 6, 70 - suave(n) * 58]; },
    });
    return function (i, f) {
      var m = Math.round(minutos[i] + (minutos[i + 1] - minutos[i]) * f);
      if (m === antes) return;
      antes = m;
      hora.textContent = ("0" + Math.floor(m / 60) % 24).slice(-2) + ":" + ("0" + m % 60).slice(-2);
      if (texto.textContent !== fase(m)) texto.textContent = fase(m);
      hs.classList.toggle("escuro", pinta(m));
    };
  }

  function dia(hs, fim) {
    var interno = $(".hs-in", hs), pista = $(".pista", hs), trilha = $(".track", hs);
    var cartoes = $$(".mo", hs), pontos = $$(".pontos i", hs), e = $("[data-r3]", hs), vivo = null;
    function ligar3d() {
      if (!e) return;
      var desliga = window.lugar3d && window.lugar3d(e, function (M3) { vivo = M3.slot(e, M3.scenes.roll(e.dataset.r3)); return vivo; });
      if (desliga) fim.push(desliga);
    }
    if (reduz) { hs.dataset.m = "native"; ligar3d(); return; }
    hs.dataset.m = "pin";
    interno.removeAttribute("tabindex");

    var n = cartoes.length, p = null, quadro = 0, antes = 0, parado = 0, perto = true, voava = false, medidas = [], vw = 0, vh = 0, ecos = [], luz = [];
    var pinta = relogio(hs, cartoes);
    // O dia dá a volta: antes do primeiro cartão aparece a noite de ontem, depois do último a manhã seguinte. São cópias de enfeite.
    function ecoar(quantos) {
      if (ecos.length === quantos * 2) return;
      ecos.forEach(function (x) { x.remove(); });
      ecos = [];
      function copia(c) { var x = c.cloneNode(true); x.classList.remove("ativo"); x.classList.add("eco"); x.style.removeProperty("--a"); x.setAttribute("aria-hidden", "true"); ecos.push(x); return x; }
      for (var k = 0; k < quantos; k++) {
        trilha.insertBefore(copia(cartoes[n - 1 - k]), trilha.firstChild);
        trilha.appendChild(copia(cartoes[k]));
      }
    }
    function medir() {
      // a barra do navegador do celular muda a altura a toda hora: só refaz a seção quando muda de verdade
      if (innerWidth !== vw || Math.abs(innerHeight - vh) > 120) { vw = innerWidth; vh = innerHeight; hs.style.height = Math.round(vh * (1 + (n - 1) * 0.55)) + "px"; }
      ecoar(Math.min(n, Math.ceil(hs.clientWidth / 2 / (cartoes[0].offsetWidth + 16))));
      medidas = cartoes.map(function (c) { return { x: c.offsetLeft + trilha.offsetLeft, w: c.offsetWidth }; });
      acorda();
    }
    function alvo() {
      var b = hs.getBoundingClientRect();
      var q = limita(-b.top / Math.max(1, b.height - innerHeight), 0, 1) * (n - 1);
      var i = Math.min(n - 2, Math.floor(q));
      // pausa nos primeiros e nos últimos 25 % de cada trecho; com a rolagem parada, assenta no cartão mais perto
      var t = i + suave((q - i - 0.25) * 2);
      return parado > 0.25 ? Math.round(t) : t;
    }
    function desenha(anterior) {
      var i = Math.min(n - 2, Math.floor(p)), f = p - i, a = medidas[i], c = medidas[i + 1];
      var ca = a.x + a.w / 2, salto = c.x + c.w / 2 - ca;
      var meio = ca + salto * f;
      // o cartão da vez fica sempre no meio da tela, em qualquer largura
      pista.style.transform = "translate3d(" + (hs.clientWidth / 2 - meio) + "px,0,0)";
      pinta(i, f);
      cartoes.forEach(function (x, k) {
        var ativo = 1 - Math.min(1, Math.abs(k - p));
        if (ativo === luz[k]) return;
        luz[k] = ativo;
        x.style.setProperty("--a", ativo.toFixed(3));
        x.classList.toggle("ativo", ativo > 0.5);
        if (pontos[k]) pontos[k].style.setProperty("--a", ativo.toFixed(3));
      });
      if (!e) return;
      // o pulo ocupa o miolo do trecho: nas pontas o mascote está pousado, mesmo andando sem parar
      var g1 = limita((f - 0.1) / 0.8, 0, 1);
      var x = ca + salto * (g1 + suave(g1)) / 2;
      var y = -Math.sin(Math.PI * g1) * 46;
      e.style.transform = "translate3d(" + (x - e.offsetWidth / 2) + "px," + y + "px,0)";
      if (vivo) vivo.olhar = (p - anterior) * 60;
      // pousou: chegou a um cartão (ou passou por ele, andando depressa)
      var voa = Math.abs(p - Math.round(p)) > 0.1;
      if (voava && (!voa || Math.floor(p) !== Math.floor(anterior))) {
        if (vivo && vivo.pousou) vivo.pousou();
        e.classList.remove("amassa");
        if (!e.classList.contains("on3")) { void e.offsetWidth; e.classList.add("amassa"); }
      }
      voava = voa;
    }
    function passo(agora) {
      quadro = 0;
      var dt = Math.min(0.1, (agora - antes) / 1000 || 0.016);
      antes = agora;
      parado += dt;
      var t = alvo(), anterior = p === null ? t : p;
      // fora da tela não há o que animar: vai direto
      if (p === null || !perto) p = t;
      else p += limita((t - p) * (1 - Math.exp(-dt * 6)), -1.5 * dt, 1.5 * dt);
      if (Math.abs(t - p) < 0.002) p = t;
      desenha(anterior);
      if (vivo) vivo.dirty = true;
      if (perto && (p !== t || parado < 0.4)) quadro = requestAnimationFrame(passo);
      else if (vivo) vivo.olhar = 0;
    }
    function acorda() { if (!quadro && medidas.length) { antes = performance.now(); quadro = requestAnimationFrame(passo); } }
    function rolou() { parado = 0; acorda(); }
    medir();
    ligar3d();
    addEventListener("scroll", rolou, { passive: true });
    addEventListener("resize", medir);
    var ro = new ResizeObserver(medir);
    ro.observe(trilha);
    var io = new IntersectionObserver(function (es) { perto = es[es.length - 1].isIntersecting; acorda(); }, { rootMargin: "200px" });
    io.observe(hs);
    fim.push(function () { removeEventListener("scroll", rolou); removeEventListener("resize", medir); ro.disconnect(); io.disconnect(); cancelAnimationFrame(quadro); ecos.forEach(function (x) { x.remove(); }); });
  }

  /* Entrada ao aparecer, uma vez só: `data-anima` esconde, `.on` mostra. Sem JavaScript ou com reduzir movimento nada é escondido. */
  function entrada(secao, alvos, parte, fim) {
    if (reduz || !("IntersectionObserver" in window)) return;
    secao.dataset.anima = "1";
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add("on"); io.unobserve(x.target); } });
    }, { threshold: parte });
    alvos.forEach(function (a) { io.observe(a); });
    fim.push(function () { io.disconnect(); });
  }

  /*
   * As telas que passam dentro do celular: rolagem com encaixe (o dedo funciona sozinho), pontinhos e avanço automático.
   * O avanço para de vez quando a pessoa mexe, e espera enquanto o mouse ou o foco está em cima. Uma cópia da primeira
   * tela no fim faz a volta sem rebobinar.
   */
  var PASSA = 3400;
  // Prévia do Liquid Glass (js/vidro-liga.js): as telas só trocam pela mão da pessoa, também arrastando com o mouse
  var VIDRO = document.documentElement.classList.contains("vidro");
  function arrasta(c, fim) {
    var de = 0, rolagem = 0, puxa = false;
    function desce(e) {
      if (e.pointerType !== "mouse" || e.button) return;
      puxa = true; de = e.clientX; rolagem = c.scrollLeft;
      c.classList.add("puxando");
      e.preventDefault();
    }
    function move(e) { if (puxa) c.scrollLeft = rolagem - (e.clientX - de); }
    function solta(e) {
      if (!puxa) return;
      puxa = false;
      var andou = e.clientX - de, w = c.clientWidth, i = Math.round(rolagem / w);
      // 15% da tela já troca; o encaixe volta só depois de a rolagem terminar, senão ele pula
      if (Math.abs(andou) > w * 0.15) i += andou < 0 ? 1 : -1;
      c.scrollTo({ left: Math.max(0, i) * w, behavior: reduz ? "instant" : "smooth" });
      setTimeout(function () { if (!puxa) c.classList.remove("puxando"); }, 450);
    }
    c.addEventListener("pointerdown", desce);
    addEventListener("pointermove", move);
    addEventListener("pointerup", solta);
    addEventListener("pointercancel", solta);
    fim.push(function () { removeEventListener("pointermove", move); removeEventListener("pointerup", solta); removeEventListener("pointercancel", solta); });
  }
  function carrossel(c, fim) {
    var telas = $$(".fone-t", c), n = telas.length, atual = 0, tempo = 0, visivel = false, em_cima = false, mexeu = reduz || VIDRO, primeira = true;
    if (n < 2) return;
    var copia = telas[0].cloneNode(true);
    copia.setAttribute("aria-hidden", "true");
    $("img", copia).alt = "";
    c.appendChild(copia);
    var nav = document.createElement("div");
    nav.className = "carro-nav";
    nav.innerHTML = "<b></b><div>" + telas.map(function (t) { return '<button type="button" aria-label="Ver a tela ' + t.dataset.nome + '"></button>'; }).join("") + "</div>";
    c.closest(".cel").insertAdjacentElement("afterend", nav);
    var nome = $("b", nav), pontos = $$("button", nav);
    function marca() {
      atual = Math.round(c.scrollLeft / c.clientWidth);
      nome.textContent = c.closest(".cel").dataset.tela = telas[atual % n].dataset.nome;
      pontos.forEach(function (p, i) { p.setAttribute("aria-current", i === atual % n); });
    }
    function vai(i, seco) { c.scrollTo({ left: i * c.clientWidth, behavior: seco || reduz ? "instant" : "smooth" }); }
    function rolou() {
      marca();
      if (c.scrollLeft >= n * c.clientWidth - 1) vai(0, true);
    }
    function agenda() {
      clearTimeout(tempo);
      if (!visivel || em_cima || mexeu) return;
      // a primeira espera é maior: o aparelho ainda está entrando na tela
      tempo = setTimeout(function () { primeira = false; if (!document.hidden) vai(atual + 1); agenda(); }, primeira ? PASSA + 2200 : PASSA);
    }
    function para() { mexeu = true; agenda(); }
    var fig = c.closest("figure");
    fig.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") { em_cima = true; agenda(); } });
    fig.addEventListener("pointerleave", function () { em_cima = false; agenda(); });
    fig.addEventListener("focusin", function () { em_cima = true; agenda(); });
    fig.addEventListener("focusout", function () { em_cima = false; agenda(); });
    if (VIDRO) arrasta(c, fim);
    c.addEventListener("pointerdown", para);
    c.addEventListener("keydown", para);
    c.addEventListener("scroll", rolou, { passive: true });
    pontos.forEach(function (p, i) { p.onclick = function () { para(); vai(i); }; });
    marca();
    var ro = new ResizeObserver(function () { vai(atual % n, true); });
    ro.observe(c);
    var io = new IntersectionObserver(function (es) { visivel = es[es.length - 1].isIntersecting; agenda(); }, { threshold: 0.4 });
    io.observe(c);
    fim.push(function () { clearTimeout(tempo); io.disconnect(); ro.disconnect(); nav.remove(); copia.remove(); });
  }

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

    dentro(".hs").forEach(function (hs) { dia(hs, fim); });

    // Antes e depois, e os cartões da rotina.
    dentro(".cmpx").forEach(function (c) { entrada(c, [c], 0.3, fim); });
    dentro(".carro").forEach(function (c) { carrossel(c, fim); });
    dentro(".sk").forEach(function (c) { entrada(c, $$("li", c), 0.2, fim); });

    // Sanfona das funções.
    var ondas = dentro(".wv");
    ondas.forEach(function (w) {
      var caixa = w.closest(".acc");
      if (caixa) caixa.dataset.on = "1";
      $(".in", w).inert = !w.classList.contains("on");
      function abre() {
        ondas.forEach(function (x) {
          var on = x === w;
          x.classList.toggle("on", on);
          $("button", x).setAttribute("aria-expanded", on);
          $(".in", x).inert = !on;
        });
      }
      // com mouse, passar por cima já abre; no toque (e no teclado) é o clique
      $("button", w).onclick = abre;
      w.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse" && matchMedia("(min-width:861px)").matches) abre(); });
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
          ph.style.transform = "rotateY(" + (-7 + Math.sin(q * Math.PI * 2) * 5) + "deg) rotateX(" + (2 - Math.sin(w * Math.PI) * 2) + "deg)";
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

    return function () { fim.forEach(function (f) { f(); }); fim = []; };
  };

  // Quando as fontes carregam o texto muda de largura: os trechos presos do início (GSAP) refazem as contas.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { window.ligarPagina(document.body); });
  else window.ligarPagina(document.body);
})();
