/* Vídeos em Stories: troca a cada 6 s, só toca com o telefone na tela. */
(function () {
  var root = document.getElementById("reels");
  if (!root) return;
  var phone = root.querySelector(".st-phone");
  var items = [].slice.call(root.querySelectorAll(".st-item"));
  var bars = [].slice.call(root.querySelectorAll(".st-bars i"));
  var picks = [].slice.call(root.querySelectorAll(".st-list button"));
  var reduce = matchMedia("(prefers-reduced-motion: reduce)");
  var DUR = 6000;
  var cur = 0, timer = 0, onScreen = false;
  // WCAG 2.2.2: segurar, passar o mouse ou focar com o teclado pausa a troca automática.
  var hold = { press: false, hover: false, focus: false };

  function stopTimer() { clearTimeout(timer); timer = 0; }
  function paused() { return hold.press || hold.hover || hold.focus; }
  function canPlay() { return onScreen && !reduce.matches && !document.hidden; }
  function pauseAll() { items.forEach(function (f) { f.querySelector("video").pause(); }); }

  // O tempo manda (o vídeo está em loop, então "ended" nunca vem).
  // Cada troca cancela o timer anterior: dois toques rápidos não acumulam.
  function show(i) {
    cur = (i + items.length) % items.length;
    stopTimer();
    var playing = canPlay();
    items.forEach(function (f, k) {
      var v = f.querySelector("video");
      f.hidden = k !== cur;
      v.controls = reduce.matches;
      if (k !== cur) v.pause();
    });
    picks.forEach(function (b, k) { b.setAttribute("aria-current", k === cur ? "true" : "false"); });
    bars.forEach(function (b, k) {
      b.classList.remove("now");
      b.classList.toggle("done", k < cur);
    });
    if (!playing) return;
    var v = items[cur].querySelector("video");
    v.currentTime = 0;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
    if (!paused()) arm();
  }

  // Barrinha e timer de 6 s do vídeo atual. Nunca avança sozinho ao retomar.
  function arm() {
    stopTimer();
    bars[cur].classList.remove("now");
    void bars[cur].offsetWidth; // reinicia a animação da barrinha
    bars[cur].classList.add("now");
    timer = setTimeout(function () { show(cur + 1); }, DUR);
  }

  function freeze() {
    stopTimer();
    bars[cur].classList.remove("now");
    items[cur].querySelector("video").pause();
  }

  function release() {
    if (paused() || !canPlay()) return;
    var p = items[cur].querySelector("video").play();
    if (p && p.catch) p.catch(function () {});
    arm();
  }

  function setHold(key, on) {
    var was = paused();
    hold[key] = on;
    if (!was && paused()) freeze();
    else if (was && !paused()) release();
  }

  function halt() { stopTimer(); pauseAll(); bars.forEach(function (b) { b.classList.remove("now"); }); }
  function sync() { if (canPlay()) { if (paused()) freeze(); else show(cur); } else halt(); }

  root.querySelector(".st-next").addEventListener("click", function () { show(cur + 1); });
  root.querySelector(".st-prev").addEventListener("click", function () { show(cur - 1); });
  picks.forEach(function (b, k) { b.addEventListener("click", function () { show(k); }); });
  root.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight") show(cur + 1);
    else if (e.key === "ArrowLeft") show(cur - 1);
  });
  phone.addEventListener("pointerdown", function () { setHold("press", true); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) {
    phone.addEventListener(t, function () { setHold("press", false); });
  });
  // Toque emula mouseenter e deixaria pausado: só o mouse conta como "passar por cima".
  phone.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") setHold("hover", true); });
  phone.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") setHold("hover", false); });
  // Foco por clique/toque não pausa (senão um toque em "próximo" travaria); só foco de teclado.
  phone.addEventListener("focusin", function (e) { if (e.target.matches(":focus-visible")) setHold("focus", true); });
  phone.addEventListener("focusout", function (e) { if (!phone.contains(e.relatedTarget)) setHold("focus", false); });
  document.addEventListener("visibilitychange", sync);
  if (reduce.addEventListener) reduce.addEventListener("change", function () { show(cur); sync(); });

  show(0);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; sync(); }, { threshold: 0.4 }).observe(phone);
  }
})();
