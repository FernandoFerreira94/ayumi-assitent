"use client";

import { useEffect, useRef, useState } from "react";
import { EASE, quadrosDaViagem, VIAGEM_MS } from "@/components/entrada/viagem";
import { alvoDaAbertura, emRelacao, lugarDaCaixa, podeSeguir } from "./abertura";
import { Mascot } from "./Mascot";
import { MASCOTS } from "./mascots";
import { Wordmark } from "./Wordmark";

/** Quando o mascote abre os olhos, depois de surgir de olhos fechados. */
const EYES_MS = 1500;
/** De quanto em quanto tempo olha se a tela de baixo já chegou. */
const OLHAR_MS = 80;
/** Sem o React, o começo da página não pode ficar escondido para sempre (maior que o tempo do CSS em .splash). */
const SOLTA_MS = 8000;
export const SPLASH_KEY = "mimo-splash";

/** Um documento novo no meio da abertura (o Painel que manda para o primeiro acesso) continua de onde ela estava. */
const CONTINUA_MS = 4000;

/**
 * Roda no <head>, antes de pintar. A chave guarda quando a abertura começou e, no fim dela, "1". Se já passou nesta
 * abertura do app (ou é teste automatizado), esconde antes do primeiro quadro, para não piscar. Senão marca
 * `data-abertura` (enquanto existir, o palco do login espera para entrar com o título e os botões) e adianta a
 * animação do que já passou (`--splash-ja`).
 */
export const splashGate = `try{var d=document.documentElement,s=sessionStorage,k="${SPLASH_KEY}",n=Date.now(),t=+s.getItem(k)||n;if(n-t>${CONTINUA_MS}||navigator.webdriver||["/privacidade","/termos"].indexOf(location.pathname)>-1)d.dataset.splash="off";else{s.setItem(k,t);d.style.setProperty("--splash-ja",t-n+"ms");d.dataset.abertura="";setTimeout(function(){delete d.dataset.abertura},${SOLTA_MS})}}catch(e){}`;

const calmo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** O login e o primeiro acesso: o fundo é o mesmo, então é o mascote de lá que parte do centro e vai para o lugar. */
function entregarAoPalco(splash: HTMLElement, mascote: Element, alvo: HTMLElement) {
  const la = (alvo.querySelector("svg") ?? alvo).getBoundingClientRect();
  const escala = alvo.offsetWidth ? alvo.getBoundingClientRect().width / alvo.offsetWidth : 1;
  // Mede antes de esconder o do splash
  const de = emRelacao(mascote.getBoundingClientRect(), la, escala);
  splash.dataset.fim = "palco";
  alvo.animate(quadrosDaViagem(de, { x: 0, y: 0, s: 1 }), { duration: VIAGEM_MS });
}

/** O Painel e o resto do app: a folha sobe, cobre a tela e vira a página; o mascote vai por cima até o lugar dele. */
function virarPagina(splash: HTMLElement, boneco: HTMLElement, mascote: Element, alvo: HTMLElement | null) {
  const aqui = lugarDaCaixa(mascote.getBoundingClientRect());
  splash.dataset.fim = "folha";
  if (!alvo) return;
  const la = (alvo.querySelector("svg") ?? alvo).getBoundingClientRect();
  splash.dataset.voa = "";
  alvo.style.visibility = "hidden";
  Object.assign(boneco.style, { left: "0", top: "0" });
  boneco.animate(quadrosDaViagem(aqui, lugarDaCaixa(la)), { duration: VIAGEM_MS, fill: "forwards" }).finished.then(
    () => {
      alvo.style.visibility = "";
      // Humor e roupa podem ser outros no Painel: a troca é um esmaecer curto, no mesmo lugar
      alvo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: EASE });
    },
    () => (alvo.style.visibility = ""),
  );
}

/**
 * Abertura do app, unida à "folha que cresce": a bolha cresce, vira o mascote no mesmo fundo do login e, quando a tela
 * de baixo está pronta, entrega o mascote a ela. Quem decide a tela é o proxy (com sessão, Painel; sem, login). Só na
 * primeira abertura do app (sessionStorage zera quando o app é aberto do zero).
 */
export function Splash() {
  const [gone, setGone] = useState(false);
  const [awake, setAwake] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const boneco = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const html = document.documentElement;
    const splash = raiz.current;
    // Já visto nesta abertura: o CSS esconde ([data-splash="off"]); não precisa de timer
    if (html.dataset.splash === "off" || !splash) return;
    // O CSS começou na primeira pintura, antes do React: conta a partir de lá
    const pintado = Number(splash.querySelector(".splash-film")?.getAnimations?.()[0]?.currentTime ?? 0);
    const comecou = performance.now() - pintado + (parseFloat(html.style.getPropertyValue("--splash-ja")) || 0);
    let fim: ReturnType<typeof setTimeout> | undefined;
    const eyes = setTimeout(() => setAwake(true), Math.max(0, EYES_MS - (performance.now() - comecou)));
    const olhar = setInterval(() => {
      const alvo = alvoDaAbertura();
      const carregando = document.readyState !== "complete" || !!document.querySelector('[aria-busy="true"]');
      if (!podeSeguir({ passou: performance.now() - comecou, alvo: !!alvo, carregando })) return;
      clearInterval(olhar);
      const mascote = [...splash.querySelectorAll(".splash-kind")].find((k) => k.getBoundingClientRect().width)?.querySelector("svg");
      delete html.dataset.abertura;
      try {
        sessionStorage.setItem(SPLASH_KEY, "1");
      } catch {}
      if (!mascote || !boneco.current || calmo()) splash.dataset.fim = "calmo";
      else if (alvo?.closest("[data-palco]")) entregarAoPalco(splash, mascote, alvo);
      else virarPagina(splash, boneco.current, mascote, alvo);
      fim = setTimeout(() => setGone(true), VIAGEM_MS + 160);
    }, OLHAR_MS);
    return () => {
      clearTimeout(eyes);
      clearTimeout(fim);
      clearInterval(olhar);
    };
  }, []);

  if (gone) return null;
  return (
    // pointer-events: none: o app por baixo já está pronto, o splash não segura o toque. data-glass-skip: o vidro dos
    // botões de baixo não fotografa a abertura
    <div ref={raiz} className="splash" aria-hidden="true" data-glass-skip="">
      <div className="splash-fundo" />
      <div className="splash-folha" />
      <svg viewBox="0 0 480 420" className="splash-film">
        <defs>
          <linearGradient id="splash-film" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="0.35" stopColor="var(--m-rim-2, #FF8FB1)" />
            <stop offset="0.7" stopColor="var(--m-rim-1, #B9A6FF)" />
            <stop offset="1" stopColor="#FFFFFF" />
          </linearGradient>
        </defs>
        <circle cx="240" cy="210" r="118" fill="rgba(255,255,255,.12)" stroke="url(#splash-film)" strokeWidth="5" />
        <ellipse cx="187" cy="151" rx="21" ry="8" transform="rotate(-34 187 151)" fill="rgba(255,255,255,.8)" />
      </svg>
      <div ref={boneco} className="splash-boneco">
        <div className="splash-mimo">
          {/*
            Todos ficam no HTML e o CSS mostra só o escolhido (data-mascot no <html>, aplicado antes de pintar):
            a abertura já nasce com o mascote certo, sem esperar o React.
          */}
          {MASCOTS.map((m) => (
            <span key={m.id} className="splash-kind" data-k={m.id}>
              <Mascot kind={m.id} mood={awake ? "neutral" : "happy"} size={236} />
            </span>
          ))}
        </div>
      </div>
      <div className="splash-word">
        <Wordmark className="text-[2.4rem] !text-white" />
        <span>sua agenda com carinho</span>
      </div>
    </div>
  );
}
