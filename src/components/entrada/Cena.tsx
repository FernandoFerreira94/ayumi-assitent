"use client";

import { useContext, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import type { MascotMood, MascotWeather } from "@/components/brand/Mascot";
import { PalcoCtx, semMovimento, telaLarga } from "./contexto";
import { Palco } from "./Palco";
import type { Pose } from "./poses";

/** Quanto a cópia da cena que sai fica na tela (um pouco mais que a animação de 0,2 s). */
const FANTASMA_MS = 260;

/** Cópia inerte da cena que sai: sem id, name nem for (não duplica campo), com o texto digitado menos as senhas. */
function copiaInerte(origem: HTMLElement): HTMLElement {
  const copia = origem.cloneNode(true) as HTMLElement;
  const antes = origem.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  const depois = copia.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  antes.forEach((campo, i) => {
    const igual = depois[i];
    if (!igual) return;
    if (campo instanceof HTMLInputElement && campo.type === "password") igual.value = "";
    else igual.value = campo.value;
  });
  // O vidro pinta num canvas, que a cópia traz vazio: leva o desenho como ficou, senão o botão some antes do texto
  const telas = copia.querySelectorAll("canvas");
  origem.querySelectorAll("canvas").forEach((tela, i) => {
    if (tela.width && tela.height) telas[i]?.getContext("2d")?.drawImage(tela, 0, 0);
  });
  // Dentro de um desenho o id fica: é por ele que o degradê pinta (a cena de verdade já saiu da página)
  for (const el of [copia, ...copia.querySelectorAll<HTMLElement>(":not(svg *)")])
    for (const a of ["id", "name", "for", "autofocus", "aria-label", "data-cena"]) el.removeAttribute(a);
  // Rótulo em volta do campo ainda o nomearia: vira uma caixa comum, com o mesmo desenho
  for (const rotulo of copia.querySelectorAll("label")) {
    const caixa = document.createElement("div");
    caixa.className = rotulo.className;
    caixa.append(...rotulo.childNodes);
    rotulo.replaceWith(caixa);
  }
  return copia;
}

function deixarFantasma(origem: HTMLElement, destino: HTMLElement): HTMLElement {
  const fantasma = document.createElement("div");
  fantasma.setAttribute("data-fantasma", "");
  fantasma.setAttribute("aria-hidden", "true");
  fantasma.setAttribute("inert", "");
  fantasma.className = "pal-fantasma";
  fantasma.appendChild(copiaInerte(origem));
  destino.appendChild(fantasma);
  const area = origem.querySelector<HTMLElement>(".pal-area");
  const areaCopia = fantasma.querySelector<HTMLElement>(".pal-area");
  if (area && areaCopia) areaCopia.scrollTop = area.scrollTop;
  // Só a última fica. Depois da troca: no StrictMode a cópia da cena nova é desfeita no mesmo passo
  queueMicrotask(() => {
    if (fantasma.isConnected) destino.querySelectorAll("[data-fantasma]").forEach((f) => f !== fantasma && f.remove());
  });
  setTimeout(() => fantasma.remove(), FANTASMA_MS);
  return fantasma;
}

type Props = {
  pose: Pose;
  humor?: MascotMood;
  olhar?: readonly [number, number];
  clima?: MascotWeather;
  titulo: string;
  /** Título só para o leitor de tela: o mascote fica no meio do espaço livre. */
  tituloOculto?: boolean;
  texto?: ReactNode;
  /** Barra do alto: voltar, progresso, pular. */
  topo?: ReactNode;
  /** Rodapé sempre à vista (botões). */
  acoes?: ReactNode;
  /** Conteúdo da folha: rola por dentro quando não cabe. */
  children?: ReactNode;
};

/**
 * Uma tela da entrada dentro do `Palco`. Quem usa troca o `key` a cada passo: a cena antiga deixa uma cópia que
 * desfoca e some, a nova entra em cascata e o mascote viaja até a pose pedida.
 */
export function Cena(props: Props) {
  const palco = useContext(PalcoCtx);
  // Fora de um palco (teste ou tela solta), cria o seu
  if (!palco) {
    return (
      <Palco>
        <CenaNoPalco {...props} />
      </Palco>
    );
  }
  return <CenaNoPalco {...props} />;
}

function CenaNoPalco({ pose, humor = "neutral", olhar, clima, titulo, tituloOculto = false, texto, topo, acoes, children }: Props) {
  const palco = useContext(PalcoCtx)!;
  const id = useId();
  const camada = useRef<HTMLDivElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const cabeca = useRef<HTMLDivElement>(null);
  const h1 = useRef<HTMLHeadingElement>(null);
  const olharX = olhar?.[0];
  const olharY = olhar?.[1];

  // Diz ao palco onde o mascote fica e quanto a folha mede (e continua dizendo quando o conteúdo muda de altura)
  useLayoutEffect(() => {
    const el = corpo.current;
    if (!el) return;
    const dizer = () => {
      const h = el.offsetHeight;
      palco.publicar({
        id,
        pose,
        humor,
        olhar: olharX === undefined || olharY === undefined ? undefined : [olharX, olharY],
        clima,
        folha: pose === "cena" ? 0 : h,
        acoes: pose === "cena" ? h : 0,
        titulo: cabeca.current ? cabeca.current.offsetTop + cabeca.current.offsetHeight : 0,
        centro: tituloOculto,
      });
    };
    dizer();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(dizer);
    o.observe(el);
    if (cabeca.current) o.observe(cabeca.current);
    return () => o.disconnect();
  }, [palco, id, pose, humor, olharX, olharY, clima, tituloOculto]);

  useLayoutEffect(() => {
    palco.porTopo(topo);
  }, [palco, topo]);

  // Ao sair deixa uma cópia que desfoca e some; ao entrar (menos na primeira vez) o foco vai ao título
  const minhaCopia = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = camada.current;
    // Montou de novo sem ter saído (StrictMode, em desenvolvimento): a cópia dela mesma não vale
    minhaCopia.current?.remove();
    return () => {
      // Lido na saída: ao montar, o palco ainda não tinha ligado o lugar das cópias
      const destino = palco.fantasmas.current;
      if (!el || !destino || !el.isConnected || semMovimento() || telaLarga()) return;
      minhaCopia.current = deixarFantasma(el, destino);
    };
  }, [palco]);
  useEffect(() => {
    const primeira = palco.ePrimeira();
    const el = camada.current;
    // Campo com foco automático (login) fica com ele: o teclado não pode sumir
    if (primeira || !el || el.contains(document.activeElement)) return;
    h1.current?.focus({ preventScroll: true });
  }, [palco]);

  return (
    <div ref={camada} data-cena data-pose={pose} className="pal-camada">
      <div ref={cabeca} className="pal-titulo" data-longo={titulo.length > 28 || undefined}>
        <h1 ref={h1} tabIndex={-1} className={tituloOculto ? "sr-only" : undefined}>
          {titulo}
        </h1>
        {texto ? <div className="pal-texto">{texto}</div> : null}
      </div>
      <div ref={corpo} className="pal-corpo">
        <div className="pal-area pal-entra">{children}</div>
        <div className="pal-acoes pal-entra">{acoes}</div>
      </div>
    </div>
  );
}
