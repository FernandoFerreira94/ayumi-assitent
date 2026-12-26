/*
 * Topo do site no celular (Liquid Navbar, prancha 10): marca, "Testar grátis" e o botão de três linhas num corpo de vidro;
 * os links abrem dentro dele. Tudo é lido do topo que já existe na página, então serve para as 11 páginas.
 * "Para quem" e "O que faz" continuam na tela cheia com as mascotes: um link simples perderia essas páginas.
 */
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { followGlass, GlassLayer } from "@/components/liquid-glass/glass-layer";

type Atalho = { texto: string; href: string };
export type Topo = {
  marca: Atalho & { nome: string };
  entrar: Atalho;
  testar: Atalho;
  grupos: string[];
  secoes: Atalho[];
};

const atalho = (a: Element | null): Atalho | null => {
  const href = a?.getAttribute("href");
  return a && href ? { texto: a.textContent?.trim() ?? "", href } : null;
};

/** O que o topo de hoje tem; null = página sem ele (Privacidade e Termos). */
export function lerTopo(doc: Document): Topo | null {
  const marca = doc.querySelector("#top .seg-logo a");
  const m = atalho(marca);
  const entrar = atalho(doc.querySelector("#top .enter"));
  const testar = atalho(doc.querySelector("#top .btn"));
  const cheio = doc.querySelector(".mn-full");
  if (!marca || !m || !entrar || !testar || !cheio || !doc.querySelector(".mn-burger")) return null;
  const secoes = [...cheio.querySelectorAll("a.sec")].flatMap((a) => atalho(a) ?? []);
  // O último título é o das seções da página, que já estão na lista
  const grupos = [...cheio.querySelectorAll("h2")]
    .slice(0, secoes.length ? -1 : undefined)
    .map((h) => h.textContent?.trim() ?? "");
  return { marca: { ...m, nome: marca.getAttribute("aria-label") ?? m.texto }, entrar, testar, grupos, secoes };
}

/** Abre a tela cheia de hoje (menu.js) já no título pedido. */
function abrirGrupo(titulo: string) {
  document.querySelector<HTMLButtonElement>(".mn-burger")?.click();
  const cheio = document.querySelector<HTMLElement>(".mn-full");
  const h = [...(cheio?.querySelectorAll<HTMLElement>("h2") ?? [])].find((x) => x.textContent?.trim() === titulo);
  if (cheio && h) cheio.scrollTop = Math.max(0, h.offsetTop - 28);
}

export function Navbar({ topo, opaco }: { topo: Topo; opaco: boolean }) {
  const [aberto, setAberto] = useState(false);
  const corpo = useRef<HTMLElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const vira = (v: boolean) => {
    setAberto(v);
    if (corpo.current && !opaco) followGlass(corpo.current);
  };

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (e.target instanceof Node && !corpo.current?.contains(e.target)) vira(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      vira(false);
      botao.current?.focus();
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  });

  const grupo = (titulo: string) => (e: MouseEvent) => {
    e.preventDefault();
    vira(false);
    // Quem fecha a tela cheia volta para este botão, não para um link que já sumiu
    botao.current?.focus({ preventScroll: true });
    abrirGrupo(titulo);
  };
  return (
    <header ref={corpo} className="nv" data-glass-host="" data-aberto={aberto || undefined}>
      {opaco ? null : <GlassLayer tint={0.82} blur={4} swell={false} pull={false} restHeight={60} />}
      <div className="nv-topo">
        <a className="word" href={topo.marca.href} aria-label={topo.marca.nome}>
          {topo.marca.texto}
        </a>
        <a className="btn btn-tint" href={topo.testar.href}>
          {topo.testar.texto}
        </a>
        <button
          ref={botao}
          type="button"
          className="nv-bt"
          aria-label={aberto ? "Fechar o menu" : "Abrir o menu"}
          aria-expanded={aberto}
          aria-controls="nv-lista"
          onClick={() => vira(!aberto)}
        >
          <i />
        </button>
      </div>
      <nav id="nv-lista" className="nv-lista" aria-label="Menu" inert={!aberto}>
        <ul>
          {topo.grupos.map((g) => (
            <li key={g}>
              <button type="button" className="nv-grupo" aria-haspopup="dialog" onClick={grupo(g)}>
                {g}
              </button>
            </li>
          ))}
          {[...topo.secoes, topo.entrar].map((a) => (
            <li key={a.texto}>
              <a href={a.href} onClick={() => vira(false)}>
                {a.texto}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
