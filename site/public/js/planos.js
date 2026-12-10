/* Planos: escolha guiada (período, sozinha/equipe, faixa), Agenda automática e link do "Contratar" com a escolha. */
(function () {
  var s = document.getElementById("planos");
  if (!s) return;
  var plans = [].slice.call(s.querySelectorAll("article.plan[data-plan-id]"));
  var sizes = s.querySelector(".sizes");
  if (!plans.length || !sizes) return;

  var state = { period: "m", who: "solo", size: "empresa_2_3", ia: {} };
  plans.forEach(function (p) { state.ia[p.getAttribute("data-plan-id")] = false; });

  function planId() { return state.who === "solo" ? "individual" : state.size; }

  // Só atualiza link de plano à venda: o "Em breve" não tem href e nunca ganha um.
  function links(id) {
    [].slice.call(s.querySelectorAll('a[data-plan="' + id + '"]:not([aria-disabled])')).forEach(function (a) {
      a.href = a.getAttribute("data-base") + "&plano=" + id +
        "&ia=" + (state.ia[id] ? 1 : 0) + "&periodo=" + state.period;
    });
  }
  function allLinks() { Object.keys(state.ia).forEach(links); }

  function sync(group, match) {
    [].slice.call(group.querySelectorAll('[role="radio"]')).forEach(function (b) {
      var on = match(b);
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1; // roving tabindex: Tab entra no marcado
    });
  }

  function render() {
    s.setAttribute("data-period", state.period);
    sync(s.querySelector(".per"), function (b) { return b.getAttribute("data-p") === state.period; });
    sync(s.querySelector(".who"), function (b) { return b.getAttribute("data-who") === state.who; });
    sync(sizes, function (b) { return b.getAttribute("data-size") === state.size; });
    sizes.hidden = state.who === "solo";
    plans.forEach(function (p) { p.hidden = p.getAttribute("data-plan-id") !== planId(); });
    allLinks();
  }

  // Setas movem a seleção dentro do radiogroup, como no app.
  function arrows(group, pick) {
    group.addEventListener("click", function (e) {
      var b = e.target.closest('[role="radio"]');
      if (b && group.contains(b)) { pick(b); render(); }
    });
    group.addEventListener("keydown", function (e) {
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      var r = [].slice.call(group.querySelectorAll('[role="radio"]'));
      var i = r.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var n = r[(i + d + r.length) % r.length];
      pick(n); render(); n.focus();
    });
  }
  arrows(s.querySelector(".per"), function (b) { state.period = b.getAttribute("data-p"); });
  arrows(s.querySelector(".who"), function (b) { state.who = b.getAttribute("data-who"); });
  arrows(sizes, function (b) { state.size = b.getAttribute("data-size"); });

  plans.forEach(function (p) {
    var id = p.getAttribute("data-plan-id");
    var sw = p.querySelector("[data-ia]");
    if (!sw) return;
    sw.addEventListener("click", function () {
      state.ia[id] = !state.ia[id];
      sw.setAttribute("aria-checked", state.ia[id] ? "true" : "false");
      links(id);
    });
  });

  render();
})();
