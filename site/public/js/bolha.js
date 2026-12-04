/* Bolha, fiel ao Mascot.tsx (3D de 04/12): 4 círculos, borda furta-cor, corpo em 3 tons, sombra por dentro com luz
   rebatida, brilho macio e olhos de vidro com dois reflexos. Os filtros SVG ficam só aqui (o site não tem tamanho < 40 px).
   Cada círculo tem a classe .lobe-N na borda e no corpo, para poder separar e juntar; as animações do index.html
   dependem de .lobe, .shine, .face, .eyes, .eye, .mouth e .mouth-open. */
(function () {
  var L = [[158.4, 274.4, 81.6], [321.6, 281.2, 74.8], [240, 206.4, 102], [240, 308.4, 81.6]];
  /* um olho de vidro: degradê, linha de luz embaixo, reflexo grande em cima e pontinho; .eye é o grupo que pisca */
  function eye(p, cx) {
    return '<g class="eye"><ellipse cx="' + cx + '" cy="254" rx="16" ry="25" fill="url(#' + p + 'e)"/>' +
      '<path d="M' + (cx - 13) + ' 262.75A13 13.75 0 0 0 ' + (cx + 13) + ' 262.75" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".35"/>' +
      '<ellipse cx="' + (cx - 5) + '" cy="243" rx="7" ry="9.5" fill="#fff"/><circle cx="' + (cx + 6) + '" cy="266" r="3.4" fill="#fff" opacity=".9"/></g>';
  }
  window.Bolha = function (p) {
    var rim = L.map(function (c, i) { return '<circle class="lobe lobe-' + i + '" cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '"/>'; }).join("");
    var body = L.map(function (c, i) { return '<circle class="lobe lobe-' + i + '" cx="' + c[0] + '" cy="' + c[1] + '" r="' + (c[2] - 8) + '"/>'; }).join("");
    return '<svg class="bolha-svg" viewBox="70 95 340 305" overflow="visible" aria-hidden="true"><defs>' +
      '<radialGradient id="' + p + 'b" gradientUnits="userSpaceOnUse" cx="196" cy="158" r="270" fx="190" fy="150"><stop offset="0" stop-color="#fff"/><stop offset=".38" stop-color="#FDFCFF"/><stop offset=".78" stop-color="#E6DEFF"/><stop offset="1" stop-color="#C2B2FF"/></radialGradient>' +
      '<radialGradient id="' + p + 'sp"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".6" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + p + 'e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#201365"/><stop offset=".55" stop-color="#3B22B8"/><stop offset="1" stop-color="#8576D3"/></linearGradient>' +
      '<filter id="' + p + 'i" x="-20%" y="-20%" width="140%" height="140%">' +
      '<feGaussianBlur in="SourceAlpha" stdDeviation="22" result="b"/><feOffset in="b" dx="-14" dy="-24" result="o1"/>' +
      '<feComposite in="SourceAlpha" in2="o1" operator="arithmetic" k2="1" k3="-1" result="r1"/><feFlood flood-color="#6D4AFF" flood-opacity=".62"/><feComposite in2="r1" operator="in" result="sh"/>' +
      '<feOffset in="b" dx="7.2" dy="12.6" result="o2"/><feComposite in="SourceAlpha" in2="o2" operator="arithmetic" k2="1" k3="-1" result="r2"/><feFlood flood-color="#fff" flood-opacity=".9"/><feComposite in2="r2" operator="in" result="hl"/>' +
      '<feGaussianBlur in="SourceAlpha" stdDeviation="6" result="b2"/><feOffset in="b2" dx="0" dy="-9" result="o3"/>' +
      '<feComposite in="SourceAlpha" in2="o3" operator="arithmetic" k2="1" k3="-1" result="r3"/><feFlood flood-color="#FF8FB1" flood-opacity=".55"/><feComposite in2="r3" operator="in" result="bounce"/>' +
      '<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="sh"/><feMergeNode in="bounce"/><feMergeNode in="hl"/></feMerge></filter>' +
      '<filter id="' + p + 'd" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="22" stdDeviation="14" flood-color="#6D4AFF" flood-opacity=".38"/></filter>' +
      '<filter id="' + p + 's" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>' +
      '<linearGradient id="' + p + 'r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6D4AFF"/><stop offset=".25" stop-color="#B9A6FF"/><stop offset=".5" stop-color="#FF8FB1"/><stop offset=".75" stop-color="#E5547F"/><stop offset="1" stop-color="#8E73FF"/></linearGradient>' +
      '<radialGradient id="' + p + 'c"><stop offset="0" stop-color="#FF8FB1" stop-opacity=".75"/><stop offset="1" stop-color="#FF8FB1" stop-opacity="0"/></radialGradient>' +
      '</defs><g filter="url(#' + p + 'd)"><g fill="url(#' + p + 'r)">' + rim + '</g></g><g fill="url(#' + p + 'b)" filter="url(#' + p + 'i)">' + body + '</g>' +
      '<g class="shine"><ellipse cx="196" cy="172" rx="86" ry="54" transform="rotate(-30 196 172)" fill="url(#' + p + 'sp)" opacity=".7"/>' +
      '<ellipse cx="178" cy="150" rx="46" ry="17" transform="rotate(-34 178 150)" fill="#fff" opacity=".85" filter="url(#' + p + 's)"/>' +
      '<ellipse cx="180" cy="148" rx="30" ry="9" transform="rotate(-34 180 148)" fill="#fff"/><circle cx="230" cy="132" r="8" fill="#fff" opacity=".95"/>' +
      '<ellipse cx="338" cy="230" rx="14" ry="6" transform="rotate(40 338 230)" fill="#fff" opacity=".5"/></g>' +
      '<g class="face"><circle cx="172" cy="296" r="24" fill="url(#' + p + 'c)"/><circle cx="308" cy="296" r="24" fill="url(#' + p + 'c)"/>' +
      '<g class="eyes">' + eye(p, 202) + eye(p, 278) + '</g>' +
      '<path class="mouth" d="M249.7 293.05A12 12 0 0 1 230.3 293.05" fill="none" stroke="#3B22B8" stroke-linecap="round" stroke-width="6"/>' +
      '<path class="mouth-open" d="M226 290 Q240 316 254 290 Z" fill="#3B22B8" opacity="0"/></g></svg>';
  };
  /* olhos seguem o cursor; piscada periódica e ao toque */
  window.bolhaAlive = function (host) {
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var eyes = host.querySelector(".eyes");
    addEventListener("pointermove", function (e) {
      var r = host.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      var d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 320);
      eyes.setAttribute("transform", "translate(" + (dx / d * 10 * m).toFixed(1) + " " + (dy / d * 8 * m).toFixed(1) + ")");
    }, { passive: true });
    function blink() {
      if (reduce || !window.gsap) return;
      gsap.fromTo(host.querySelectorAll(".eye"), { scaleY: 1 }, { scaleY: .1, transformOrigin: "50% 50%", duration: .08, yoyo: true, repeat: 1 });
    }
    host.addEventListener("click", function () {
      blink();
      if (window.gsap && !reduce) gsap.fromTo(host.querySelector(".bolha-svg"), { scaleX: 1, scaleY: 1 }, { scaleX: 1.12, scaleY: .9, duration: .14, yoyo: true, repeat: 1, transformOrigin: "50% 100%" });
    });
    setInterval(function () { if (!document.hidden) blink(); }, 4200);
  };
  /* campo de bolhas furta-cor em canvas, reage ao cursor */
  window.bubbleField = function (cv, opt) {
    opt = opt || {};
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var cx = cv.getContext("2d"), W, H, B = [], m = { x: -999, y: -999 }, on = true, speed = 1;
    function nb(any) { return { x: Math.random() * W, y: any ? Math.random() * H : H + 40, r: 4 + Math.random() * (opt.max || 22), v: .2 + Math.random() * .5, p: Math.random() * 6.3 }; }
    function size() {
      var d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
      B = []; for (var i = 0; i < Math.round(W / (opt.density || 60)); i++) B.push(nb(true));
    }
    function draw(t) {
      cx.clearRect(0, 0, W, H);
      for (var i = 0; i < B.length; i++) {
        var b = B[i];
        if (!reduce) { b.y -= b.v * speed; b.x += Math.sin(t * .001 + b.p) * .3; }
        var dx = b.x - m.x, dy = b.y - m.y, d = Math.hypot(dx, dy);
        if (d < 130 && d > 0) { b.x += dx / d * 2; b.y += dy / d * 2; }
        if (b.y < -50) B[i] = nb(false);
        var g = cx.createLinearGradient(b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r);
        g.addColorStop(0, "rgba(109,74,255,.55)"); g.addColorStop(.5, "rgba(255,143,177,.55)"); g.addColorStop(1, "rgba(142,115,255,.55)");
        cx.strokeStyle = g; cx.lineWidth = 1.6; cx.beginPath(); cx.arc(b.x, b.y, b.r, 0, 6.283); cx.stroke();
        cx.fillStyle = "rgba(255,255,255,.75)"; cx.beginPath(); cx.arc(b.x - b.r * .35, b.y - b.r * .35, Math.max(1, b.r * .18), 0, 6.283); cx.fill();
      }
    }
    function loop(t) { if (on) draw(t); if (!reduce) requestAnimationFrame(loop); }
    size(); addEventListener("resize", size);
    addEventListener("pointermove", function (e) { var r = cv.getBoundingClientRect(); m.x = e.clientX - r.left; m.y = e.clientY - r.top; }, { passive: true });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { on = e[0].isIntersecting; }).observe(cv);
    requestAnimationFrame(loop); if (reduce) draw(0);
    return { setSpeed: function (s) { speed = s; } };
  };
  /* scroll suave quando a lib carregar */
  window.smooth = function () {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !window.Lenis || !window.gsap) return;
    var l = new Lenis({ lerp: .09 });
    l.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(function (t) { l.raf(t * 1000); }); gsap.ticker.lagSmoothing(0);
  };
})();
