/* Barbearia: ferramentas douradas (tesoura, pente, navalha, bigode) subindo no fundo do topo, as mesmas do login
   do Topete (src/app/login/LoginPanelBubbles.tsx), e o scroll suave da página inicial. */
(function () {
  function scissors(c) { c.beginPath(); c.arc(-.45, .55, .28, 0, 6.283); c.moveTo(.73, .55); c.arc(.45, .55, .28, 0, 6.283); c.moveTo(-.3, .3); c.lineTo(.45, -.9); c.moveTo(.3, .3); c.lineTo(-.45, -.9); c.stroke(); }
  function comb(c) { c.beginPath(); c.roundRect ? c.roundRect(-.9, -.5, 1.8, .35, .1) : c.rect(-.9, -.5, 1.8, .35); for (var x = -.75; x <= .76; x += .25) { c.moveTo(x, -.15); c.lineTo(x, .5); } c.stroke(); }
  function razor(c) { c.beginPath(); c.moveTo(-.9, .15); c.lineTo(.1, .15); c.quadraticCurveTo(.1, -.45, -.55, -.45); c.lineTo(-.9, -.45); c.closePath(); c.moveTo(.1, .15); c.lineTo(.9, .45); c.stroke(); }
  function mustache(c) { c.beginPath(); c.moveTo(0, -.1); c.bezierCurveTo(-.3, -.45, -.7, -.2, -.95, -.4); c.bezierCurveTo(-.8, .25, -.3, .2, 0, .05); c.bezierCurveTo(.3, .2, .8, .25, .95, -.4); c.bezierCurveTo(.7, -.2, .3, -.45, 0, -.1); c.stroke(); }
  var TOOLS = [scissors, comb, razor, mustache];
  window.toolField = function (cv) {
    if (!cv || !cv.getContext) return;
    var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var cx = cv.getContext("2d"), W, H, B = [], m = { x: -999, y: -999 }, on = true;
    function nb(any) { return { x: Math.random() * W, y: any ? Math.random() * H : H + 40, r: 4 + Math.random() * 18, v: .2 + Math.random() * .45, p: Math.random() * 6.3, k: Math.floor(Math.random() * 4) }; }
    function size() {
      var d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight;
      cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0);
      B = []; for (var i = 0; i < Math.round(W / 70); i++) B.push(nb(true));
    }
    function draw(t) {
      cx.clearRect(0, 0, W, H);
      for (var i = 0; i < B.length; i++) {
        var b = B[i];
        if (!reduce) { b.y -= b.v; b.x += Math.sin(t * .001 + b.p) * .3; }
        var dx = b.x - m.x, dy = b.y - m.y, d = Math.hypot(dx, dy);
        if (d < 130 && d > 0) { b.x += dx / d * 2; b.y += dy / d * 2; }
        if (b.y < -50) B[i] = nb(false);
        var r = 10 + b.r * .8;
        cx.save(); cx.translate(b.x, b.y); cx.rotate(Math.sin(t * .0006 + b.p) * .5 + b.p); cx.scale(r, r);
        cx.lineWidth = 1.6 / r; cx.lineCap = "round"; cx.lineJoin = "round";
        cx.strokeStyle = "rgba(183,121,31," + (.28 + b.r / 22 * .32) + ")";
        TOOLS[b.k](cx); cx.restore();
      }
    }
    function loop(t) { if (on && !document.hidden) draw(t); if (!reduce) requestAnimationFrame(loop); }
    size(); addEventListener("resize", function () { if (cv.clientWidth !== W) size(); });
    addEventListener("pointermove", function (e) { var r = cv.getBoundingClientRect(); m.x = e.clientX - r.left; m.y = e.clientY - r.top; }, { passive: true });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { on = e[0].isIntersecting; }).observe(cv);
    requestAnimationFrame(loop); if (reduce) draw(0);
  };
  window.topeteSmooth = function () {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !window.Lenis || !window.gsap) return;
    var l = new Lenis({ lerp: .09 });
    l.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(function (t) { l.raf(t * 1000); }); gsap.ticker.lagSmoothing(0);
  };
})();
