/*
 * O céu do "um dia": manhã arejada com sol, nuvens e folhas ao vento; noite com lua, estrelas e estrela cadente.
 *   var pinta = ceu(elemento, { sol: function (d) { return [x, y]; }, lua: function (n) { return [x, y]; } });
 *   pinta(minutos);   // minutos desde a meia-noite; devolve true quando o céu está escuro (texto claro por cima)
 * As posições são em % da tela (vw, svh). Quem chama decide a hora; aqui só se desenha. Estilo: home.css, "céu".
 */
(function () {
  // minuto, cor de cima, cor de baixo
  var CORES = [[360, "#ffd9c7", "#fff3e6"], [480, "#bfe2ff", "#fff1e2"], [600, "#a6d8ff", "#f3faff"], [840, "#9bd2ff", "#eef8ff"], [960, "#aed6ff", "#fff0d8"], [1065, "#ffc592", "#ffe6cf"], [1125, "#f58f8b", "#c9a0f0"], [1185, "#4a2ea0", "#9a5fd6"], [1290, "#1a1150", "#43259c"], [1427, "#0d0828", "#1b1340"]];
  var ANOITECE = 1110, ESCURECE = 1150;

  var NUVEM = '<svg viewBox="0 0 240 110" aria-hidden="true"><path fill="url(#ceu-nuvem)" d="M52 100C24 100 6 86 6 67c0-17 13-29 31-31C42 17 60 6 80 9c9-7 21-9 33-6 17 4 28 15 32 29 9-5 21-5 31 0 11 5 18 14 19 25 21 0 39 8 39 22 0 13-14 21-33 21z"/><path fill="#fff" opacity=".75" d="M58 48c6-18 24-27 42-21 14-10 34-4 39 12-16-9-29-6-37 3-14-8-31-6-44 6z"/></svg>';
  var FOLHA = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 36C2 16 14 3 37 3c1 22-10 35-28 31z" fill="currentColor"/><path d="M4 37C12 26 20 18 31 9M14 26l-1-10M20 20l10-1" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="1.6" stroke-linecap="round"/></svg>';
  var LUA = '<svg viewBox="0 0 200 200" aria-hidden="true"><defs><radialGradient id="ceu-lua" cx=".36" cy=".32" r=".78"><stop offset="0" stop-color="#fffdf4"/><stop offset=".5" stop-color="#f6ecff"/><stop offset=".82" stop-color="#cdbcf7"/><stop offset="1" stop-color="#9580dc"/></radialGradient><radialGradient id="ceu-cratera" cx=".62" cy=".66" r=".7"><stop offset="0" stop-color="#e9dfff"/><stop offset="1" stop-color="#b9a6ea"/></radialGradient></defs><circle cx="100" cy="100" r="100" fill="url(#ceu-lua)"/><g fill="url(#ceu-cratera)" opacity=".72"><circle cx="70" cy="62" r="19"/><circle cx="128" cy="86" r="26"/><circle cx="62" cy="122" r="13"/><circle cx="104" cy="146" r="18"/><circle cx="112" cy="38" r="8"/><circle cx="156" cy="128" r="11"/><circle cx="36" cy="92" r="7"/><circle cx="88" cy="96" r="5"/><circle cx="140" cy="160" r="6"/></g></svg>';
  var BRILHO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 0c.8 7.600 3.600 11.200 12 12-8.400.8-11.200 4.400-12 12-.8-7.600-3.600-11.200-12-12C8.400 11.200 11.200 7.600 12 0z"/></svg>';

  // Sorteio com semente: o céu é o mesmo a cada visita, e as fotos de conferência também.
  function dado(s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  function entre(r, a, b) { return a + (b - a) * r(); }
  function limita(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mistura(a, b, k) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
    return "rgb(" + [16, 8, 0].map(function (d) { var u = (x >> d) & 255; return Math.round(u + (((y >> d) & 255) - u) * k); }).join(",") + ")";
  }

  function nuvens(r, n) {
    var h = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="ceu-nuvem" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stop-color="#fff"/><stop offset="1" stop-color="#d6e6fb"/></linearGradient></defs></svg>';
    for (var i = 0; i < n; i++) {
      var perto = (i % 3) / 2, dura = 150 - perto * 60 + r() * 20;
      h += '<i class="nuvem" style="--w:' + (0.55 + perto * 0.6).toFixed(2) + ";--o:" + (0.75 + perto * 0.25) + ";top:" + [9, 62, 72, 80, 15, 22][i % 6] + "%;animation-duration:" + dura.toFixed(0) + "s;animation-delay:-" + (dura * ((i + 0.35) / n)).toFixed(0) + 's">' + NUVEM + "</i>";
    }
    return h;
  }
  function folhas(r, n) {
    var cores = ["#4fae6d", "#7cc46b", "#2f9466", "#a9cf5a", "#f0b44c"], h = "";
    for (var i = 0; i < n; i++) {
      var dura = entre(r, 11, 20);
      h += '<i class="folhinha" style="top:' + entre(r, 4, 82).toFixed(0) + "%;color:" + cores[i % cores.length] + ";--t:" + entre(r, 16, 34).toFixed(0) + "px;animation-duration:" + dura.toFixed(1) + "s;animation-delay:-" + (dura * r()).toFixed(1) + 's"><b style="animation-duration:' + entre(r, 3, 5.5).toFixed(1) + "s;animation-delay:-" + entre(r, 0, 5).toFixed(1) + 's">' + FOLHA + "</b></i>";
    }
    return h;
  }
  function brilhos(r, n) {
    var h = "";
    for (var i = 0; i < n; i++) h += '<i class="brilho" style="left:' + ((i + r()) * 100 / n).toFixed(0) + "%;top:" + entre(r, 5, 88).toFixed(0) + "%;--t:" + entre(r, 12, 26).toFixed(0) + "px;animation-duration:" + entre(r, 2.6, 5).toFixed(1) + "s;animation-delay:-" + entre(r, 0, 5).toFixed(1) + 's">' + BRILHO + "</i>";
    return h;
  }

  // Uma camada de estrelas: desenhada uma vez, depois só a opacidade da camada respira.
  function estrelas(tela, w, h, semente) {
    var dpr = w > 1000 ? 1 : Math.min(2, devicePixelRatio || 1), r = dado(semente);
    tela.width = w * dpr; tela.height = h * dpr;
    var g = tela.getContext("2d"), n = limita(Math.round(w * h / 2300), 170, 1100);
    g.scale(dpr, dpr);
    for (var i = 0; i < n; i++) {
      var x = r() * w, y = r() * h, forca = Math.pow(r(), 4), raio = 0.6 + forca * 1.9;
      g.fillStyle = ["#ffffff", "#ffffff", "#d9ccff", "#ffe6c4", "#cfe3ff"][Math.floor(r() * 5)];
      g.globalAlpha = 0.45 + r() * 0.55;
      if (forca > 0.45) { g.shadowColor = g.fillStyle; g.shadowBlur = 8 * dpr; } else g.shadowBlur = 0;
      g.beginPath(); g.arc(x, y, raio, 0, 7); g.fill();
    }
  }

  window.ceu = function (el, lugar) {
    var r = dado(77), pequeno = innerWidth <= 860;
    el.innerHTML = '<div class="de-noite"><i class="via"></i><canvas></canvas><canvas></canvas>' + brilhos(r, pequeno ? 7 : 16) + '<i class="cadente"></i><i class="cadente"></i><i class="lua">' + LUA + '</i></div><div class="de-dia"><i class="sol"><b></b></i>' + nuvens(r, pequeno ? 4 : 6) + folhas(r, pequeno ? 9 : 20) + "</div>";
    var noite = el.children[0], dia = el.children[1], sol = el.querySelector(".sol"), lua = el.querySelector(".lua"), telas = el.querySelectorAll("canvas"), feito = "", antes = -1;
    function semear() {
      var agora = el.clientWidth + "x" + Math.round(el.clientHeight / 130);
      if (!el.clientWidth || agora === feito) return;
      feito = agora;
      for (var i = 0; i < telas.length; i++) estrelas(telas[i], el.clientWidth, el.clientHeight, 11 + i * 90);
    }
    // As estrelas ficam prontas ainda de dia, com a página ociosa: desenhar na hora em que a noite entra trava a rolagem.
    var ocioso = window.requestIdleCallback || function (f) { setTimeout(f, 200); }, marcado = false;
    function semearDepois() {
      if (marcado) return;
      marcado = true;
      ocioso(function () { marcado = false; semear(); });
    }
    addEventListener("resize", semearDepois);
    // longe da tela nada se mexe
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { el.classList.toggle("parado", !es[es.length - 1].isIntersecting); }).observe(el);
    return function (m) {
      if (m === antes) return m >= ESCURECE;
      antes = m;
      var j = 1;
      while (j < CORES.length - 1 && m > CORES[j][0]) j++;
      var a = CORES[j - 1], b = CORES[j], k = limita((m - a[0]) / (b[0] - a[0]), 0, 1);
      el.style.backgroundImage = "linear-gradient(180deg," + mistura(a[1], b[1], k) + "," + mistura(a[2], b[2], k) + ")";
      var q = limita((m - ANOITECE) / 150, 0, 1);
      noite.hidden = q === 0; dia.hidden = q === 1;
      noite.style.opacity = q.toFixed(2); dia.style.opacity = (1 - q).toFixed(2);
      if (!feito) semearDepois();
      var s = lugar.sol((m - 360) / 780), l = lugar.lua(limita((m - ANOITECE) / 300, 0, 1));
      sol.style.transform = "translate3d(" + s[0].toFixed(2) + "vw," + s[1].toFixed(2) + "svh,0)";
      lua.style.transform = "translate3d(" + l[0].toFixed(2) + "vw," + l[1].toFixed(2) + "svh,0)";
      return m >= ESCURECE;
    };
  };
})();
