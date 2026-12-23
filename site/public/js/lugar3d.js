/*
 * Carrega o motor 3D (m3.js) só quando um mascote ou cena está perto da tela.
 *   const desliga = lugar3d(el, (M3) => M3.slot(el, M3.scenes.unhas, { live: true }));
 * Se o 3D não vier (JavaScript do arquivo falhou, sem WebGL, economia de dados), nada acontece:
 * o SVG desenhado no HTML continua à mostra.
 */
(function () {
  var carga = null;

  function baixar() {
    if (window.M3) return Promise.resolve(window.M3);
    if (!carga) {
      carga = new Promise(function (ok, erro) {
        var s = document.createElement("script");
        s.src = "/js/m3.js?v=7"; // suba junto com VERSAO_JS: o cache é de 7 dias
        s.async = true;
        s.onload = function () {
          window.M3 ? ok(window.M3) : erro(new Error("m3.js sem M3"));
        };
        s.onerror = function () {
          carga = null; // permite nova tentativa mais adiante
          erro(new Error("m3.js não carregou"));
        };
        document.head.appendChild(s);
      });
    }
    return carga;
  }

  window.lugar3d = function (el, montar) {
    var conn = navigator.connection;
    if (!el || (conn && conn.saveData)) return function () {};
    var viva = null;
    var morto = false;
    var io = null;

    function iniciar() {
      baixar()
        .then(function (M3) {
          if (morto || viva) return;
          try {
            viva = montar(M3) || null;
          } catch (e) {
            viva = null;
          }
        })
        .catch(function () {});
    }

    if (!("IntersectionObserver" in window)) {
      iniciar();
    } else {
      io = new IntersectionObserver(
        function (es) {
          if (es.some(function (e) { return e.isIntersecting; })) {
            io.disconnect();
            io = null;
            iniciar();
          }
        },
        { rootMargin: "300px" },
      );
      io.observe(el);
    }

    return function () {
      morto = true;
      if (io) io.disconnect();
      if (viva) viva.kill();
      viva = null;
    };
  };
})();
