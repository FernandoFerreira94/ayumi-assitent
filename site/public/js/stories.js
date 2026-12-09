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

  function stopTimer() { clearTimeout(timer); timer = 0; }
  function pauseAll() { items.forEach(function (f) { f.querySelector("video").pause(); }); }

  // O tempo manda (o vídeo está em loop, então "ended" nunca vem).
  // Cada troca cancela o timer anterior: dois toques rápidos não acumulam.
  function show(i) {
    cur = (i + items.length) % items.length;
    stopTimer();
    var playing = onScreen && !reduce.matches && !document.hidden;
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
    void bars[cur].offsetWidth; // reinicia a animação da barrinha
    bars[cur].classList.add("now");
    timer = setTimeout(function () { show(cur + 1); }, DUR);
  }

  function halt() { stopTimer(); pauseAll(); bars.forEach(function (b) { b.classList.remove("now"); }); }
  function sync() { if (onScreen && !reduce.matches && !document.hidden) show(cur); else halt(); }

  root.querySelector(".st-next").addEventListener("click", function () { show(cur + 1); });
  root.querySelector(".st-prev").addEventListener("click", function () { show(cur - 1); });
  picks.forEach(function (b, k) { b.addEventListener("click", function () { show(k); }); });
  root.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight") show(cur + 1);
    else if (e.key === "ArrowLeft") show(cur - 1);
  });
  document.addEventListener("visibilitychange", sync);
  if (reduce.addEventListener) reduce.addEventListener("change", function () { show(cur); sync(); });

  show(0);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; sync(); }, { threshold: 0.4 }).observe(phone);
  }
})();
