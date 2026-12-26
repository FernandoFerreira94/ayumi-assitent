/*
 * Liquid Glass por baixo do HTML que já existe no site: a abertura, o selo do plano e as perguntas. No celular, o topo.
 * Vira site/public/js/vidro.js com `pnpm site:vidro`; só baixa com html.vidro (js/vidro-liga.js).
 */
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { COHESION } from "@/components/liquid-glass/engine";
import { GlassBadge } from "@/components/liquid-glass/glass-badge";
import { followGlass, GlassLayer, GlassStyles } from "@/components/liquid-glass/glass-layer";
import { lerTopo, Navbar } from "./navbar";
import { textoDoSelo } from "./selo";

// Os blocos das perguntas ficam perto um do outro: sem isto o motor junta todos num corpo só
COHESION.on = false;

/** Mesmo vidro claro dos cartões do app (ui/GlassFill). */
const CARTAO = { shadow: 0.35, inner: 0.2, reflection: 0.2, caustic: 0.2, mirror: 0.25, outlineColor: "#8b78e6", outlineAlpha: 0.75, outlineWidth: 1 };

function host(el: HTMLElement) {
  el.dataset.glassHost = "";
  return el;
}

/** <details> esconde tudo que não é o título quando fecha, e o vidro iria junto: cada pergunta ganha um bloco em volta. */
function blocoDaPergunta(d: HTMLDetailsElement) {
  const bloco = document.createElement("div");
  bloco.className = "pergunta";
  d.replaceWith(bloco);
  bloco.append(d);
  return host(bloco);
}

function ligar() {
  const opaco = matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches;
  const botoes = [...document.querySelectorAll<HTMLElement>("#hero .ctas .btn")].map(host);
  const perguntas = [...document.querySelectorAll<HTMLDetailsElement>(".qs details")].map(blocoDaPergunta);
  // Abrir uma pergunta empurra as de baixo: o motor acompanha até elas pararem
  const lista = document.querySelector<HTMLElement>(".qs");
  lista?.addEventListener("toggle", () => followGlass(lista), true);
  lista?.addEventListener("click", () => followGlass(lista));
  const plano = document.querySelector<HTMLElement>('.plan[data-plan-id="individual"]');
  const selo = textoDoSelo(new Date(), !document.querySelector("#planos .free")?.hasAttribute("hidden"));
  const linha = plano?.querySelector(".eq .pm");
  if (linha) linha.textContent = selo.linha;

  // O topo de hoje sai de vista só quando o de vidro entra (css/vidro.css); no computador nada muda
  const topo = lerTopo(document);
  const lugar = document.createElement("div");
  if (topo) {
    document.getElementById("top")!.before(lugar);
    document.documentElement.classList.add("nv-on");
  }

  createRoot(document.createElement("div")).render(
    <>
      <GlassStyles />
      {topo ? createPortal(<Navbar topo={topo} opaco={opaco} />, lugar, "topo") : null}
      {opaco
        ? null
        : botoes.map((b, i) =>
            createPortal(b.classList.contains("btn-tint") ? <GlassLayer material="tinted" pull={false} /> : <GlassLayer tint={0.35} pull={false} />, b, `b${i}`),
          )}
      {opaco
        ? null
        : perguntas.map((p, i) =>
            createPortal(<GlassLayer tint={0.9} blur={6} optics={CARTAO} swell={false} pull={false} slack={{ y: 160, fixedWidth: true }} />, p, `p${i}`),
          )}
      {plano ? createPortal(<GlassBadge className="selo-oferta" speed={0.2}>{selo.texto}</GlassBadge>, plano, "selo") : null}
    </>,
  );
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ligar);
else ligar();
