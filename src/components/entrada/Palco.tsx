"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Mascot, type MascotMood } from "@/components/brand/Mascot";
import type { MascotKind } from "@/components/brand/mascots";
import { useMascotKind } from "@/components/brand/useMascotKind";
import { seguirVidro } from "@/components/ui/seguirVidro";
import { PalcoCtx, semMovimento, type Pedido, type PalcoApi } from "./contexto";
import { PALCO_ID } from "./PassagemEntrada";
import { lugarDoMascote, tetoDaFolha, type Lugar, type Pose } from "./poses";
import { EASE, quadrosDaViagem, transforma, VIAGEM_MS } from "./viagem";
import "./palco.css";

/** A coluna das cenas nunca passa disto (tablet em pé): o mascote e a folha seguem essa coluna. */
const COLUNA = 448;
const VAZIO: Pedido = { id: "", pose: "cena", humor: "neutral", folha: 0, acoes: 0, titulo: 0 };

const igual = (a: Pedido, b: Pedido) =>
  a.id === b.id &&
  a.pose === b.pose &&
  a.humor === b.humor &&
  a.clima === b.clima &&
  a.folha === b.folha &&
  a.acoes === b.acoes &&
  a.titulo === b.titulo &&
  a.centro === b.centro &&
  a.olhar?.[0] === b.olhar?.[0] &&
  a.olhar?.[1] === b.olhar?.[1];

/** Parte da tela coberta pelo teclado (px), como o `KeyboardWatcher` publica no `<html>`. */
function useTeclado(): number {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const raiz = document.documentElement;
    const ler = () => setKb("kb" in raiz.dataset ? Number.parseFloat(raiz.style.getPropertyValue("--kb")) || 0 : 0);
    ler();
    const o = new MutationObserver(ler);
    o.observe(raiz, { attributes: true, attributeFilter: ["data-kb", "style"] });
    return () => o.disconnect();
  }, []);
  return kb;
}

/**
 * O palco da entrada (login, cadastro, primeiro contato e primeiro acesso): fundo, mascote e folha que nunca
 * desmontam. Cada tela é uma `Cena` dentro dele; a pessoa sente uma página só. A partir de `lg` o palco some e as
 * cenas ficam em coluna.
 */
export function Palco({
  children,
  inicio = "cena",
  kind,
  onToque,
  reacao,
  brilhos,
}: {
  children: ReactNode;
  /** Pose da primeira cena: onde o mascote já nasce no HTML do servidor, antes de o palco medir a tela. */
  inicio?: Pose;
  kind?: MascotKind;
  /** Com ele o mascote vira botão ("toque para brincar"); sem ele é só enfeite. */
  onToque?: () => void;
  /** Classe de animação do mascote (ex.: `react-pulo`); `#n` no fim reinicia a mesma reação. */
  reacao?: string | null;
  /** Desenhado junto do mascote (corações, bolhas). */
  brilhos?: ReactNode;
}) {
  const t = useTranslations("login");
  const escolhido = useMascotKind();
  const tipo = kind ?? escolhido;
  const raiz = useRef<HTMLDivElement>(null);
  const boneco = useRef<HTMLDivElement>(null);
  const fantasmas = useRef<HTMLDivElement>(null);
  const primeira = useRef(true);
  const [pedido, setPedido] = useState<Pedido>(VAZIO);
  const [tela, setTela] = useState({ w: 0, h: 0 });
  const [topo, porTopo] = useState<ReactNode>(null);
  const kb = useTeclado();

  const publicar = useCallback((p: Pedido) => setPedido((o) => (igual(o, p) ? o : p)), []);
  const ePrimeira = useCallback(() => {
    const e = primeira.current;
    primeira.current = false;
    return e;
  }, []);
  const api = useMemo<PalcoApi>(() => ({ publicar, porTopo, ePrimeira, fantasmas }), [publicar, ePrimeira]);

  useLayoutEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const ler = () => setTela((t) => (t.w === el.clientWidth && t.h === el.clientHeight ? t : { w: el.clientWidth, h: el.clientHeight }));
    ler();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(ler);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // O teclado move a folha por CSS: o vidro dos campos e botões acompanha até ela parar
  useEffect(() => seguirVidro(raiz.current), [kb]);

  const visivel = Math.max(0, tela.h - kb);
  const largura = Math.min(tela.w, COLUNA);
  const margem = (tela.w - largura) / 2;
  // Teclado aberto: o mascote fica pequeno atrás da folha, só a cabeça aparece
  const base = lugarDoMascote({
    pose: kb > 0 ? "espia" : pedido.pose,
    largura,
    altura: visivel,
    folha: pedido.folha,
    acoes: pedido.acoes,
    // Com o teclado aberto só a cabeça aparece, por trás da folha
    titulo: kb > 0 ? 0 : pedido.titulo,
    centro: pedido.centro,
  });
  const lugar: Lugar = { x: base.x + margem, y: base.y, s: kb > 0 ? base.s * 0.62 : base.s };
  const x = lugar.x;
  const y = lugar.y;
  const s = lugar.s;

  // O mesmo mascote anda de um lugar ao outro: afunda, viaja e reaparece. Nunca é outro elemento.
  const antes = useRef<{ lugar: Lugar; id: string } | null>(null);
  const viagem = useRef<{ de: string; a: Lugar; an: Animation } | null>(null);
  useLayoutEffect(() => {
    const el = boneco.current;
    if (!el || tela.w === 0 || !pedido.id) return;
    const a = antes.current;
    const alvo: Lugar = { x, y, s };
    antes.current = { lugar: alvo, id: pedido.id };
    let de = getComputedStyle(el).transform;
    el.style.transform = transforma(alvo);
    el.dataset.pronto = "";
    if (!a || typeof el.animate !== "function" || semMovimento()) return;
    const mudou = a.id !== pedido.id;
    let ini = 0;
    let a0 = a.lugar;
    const w = viagem.current;
    if (!mudou && w && w.an.playState !== "finished") {
      // A altura da folha só é medida depois da troca: a mesma viagem segue, com o destino corrigido
      if (a.lugar.x === x && a.lugar.y === y && a.lugar.s === s) return;
      ini = Number(w.an.currentTime ?? 0);
      de = w.de;
      a0 = w.a;
    } else if (!mudou) {
      if (a.lugar.x !== x || a.lugar.y !== y || a.lugar.s !== s) {
        el.animate([{ transform: de }, { transform: transforma(alvo) }], { duration: 420, easing: EASE });
      }
      return;
    }
    for (const an of el.getAnimations()) an.cancel();
    const an = el.animate(quadrosDaViagem(a0, alvo, de), { duration: VIAGEM_MS });
    an.currentTime = ini;
    viagem.current = { de, a: a0, an };
  });

  const maos = tipo === "bolha" && pedido.pose === "espia" && kb === 0 && pedido.humor !== "shy" && pedido.humor !== "peek";
  const [classeReacao] = (reacao ?? "").split("#");
  const humor: MascotMood = pedido.humor;
  const folhaAltura = pedido.pose === "cena" ? 0 : pedido.folha;
  // Antes de medir, a folha já nasce na altura da tela de espera: a página que chega não a faz subir de novo
  const espera = !pedido.id && inicio !== "cena";

  const figura = (
    <span className="pal-respira">
      <span key={reacao ?? "parado"} className={`pal-reacao ${classeReacao ?? ""}`}>
        <Mascot kind={tipo} mood={humor} size={236} idle look={pedido.olhar} weather={pedido.clima} />
      </span>
    </span>
  );

  return (
    <PalcoCtx.Provider value={api}>
      <div
        ref={raiz}
        id={PALCO_ID}
        data-palco
        data-pose={pedido.id ? pedido.pose : inicio}
        data-kb-aberto={kb > 0 ? "" : undefined}
        data-medido={pedido.id ? "" : undefined}
        className="pal"
        style={{ "--teto": `${tetoDaFolha(visivel, pedido.titulo)}px` } as CSSProperties}
      >
        {/* data-glass-skip: o vidro claro fica quase branco, como no resto do app; sobre o roxo o texto dele sumiria */}
        <div className="pal-fundo" aria-hidden="true" data-glass-skip="" />
        <div ref={boneco} data-mascote className="pal-boneco">
          {onToque ? (
            <button type="button" aria-label={t("brincar")} onClick={onToque} data-abertura-alvo="" className="pal-mascote">
              {figura}
            </button>
          ) : (
            <div aria-hidden="true" data-abertura-alvo="" className="pal-mascote">
              {figura}
            </div>
          )}
          {brilhos ? (
            <div className="pal-brilhos" aria-hidden="true">
              {brilhos}
            </div>
          ) : null}
        </div>
        <div className={`pal-folha ${espera ? "pal-folha-espera" : ""}`} style={espera ? undefined : { height: folhaAltura }} aria-hidden="true" />
        <div className="pal-maos-faixa" style={{ transform: `translateY(${visivel - folhaAltura}px)` }} aria-hidden="true">
          <div className={`pal-maos ${maos && s > 0 ? "on" : ""}`} style={{ "--maos": s / 0.86 } as CSSProperties}>
            <i />
            <i />
          </div>
        </div>
        <div className="pal-topo">{topo}</div>
        <div className="pal-cenas">{children}</div>
        <div ref={fantasmas} className="pal-fantasmas" aria-hidden="true" />
      </div>
    </PalcoCtx.Provider>
  );
}
