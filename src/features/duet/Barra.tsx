"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isNavActive } from "@/components/nav/nav-items";
import { svg, TABS } from "@/components/nav/tabs";
import { useNavText } from "@/components/nav/useNavText";
import { Icon } from "@/components/ui/Icon";
import { Reserva } from "@/components/ui/Reserva";
import { canOpenPath } from "@/features/team/access";
import { contarNovas, useConversa } from "@/features/conversa/store";
import type { Role } from "@/features/team/permissions";
import { Campo } from "./Campo";
import { useCasca } from "./casca";
import { encolhe, type Encolhe } from "./rolagem";
import { ABAS, CIRCULOS, ehRaiz } from "./rumo";

const Leque = lazy(() => import("./Leque"));
const Gaveta = lazy(() => import("./Gaveta"));

const CONVERSA = {
  href: "/conversa",
  icon: (on: boolean) => svg(<path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.6 19Z" />, on),
};
const TODAS = [CONVERSA, ...TABS];
type Aba = { href: string; icon: (on: boolean) => React.ReactNode };
const doLugar = (lugares: readonly string[], role: Role): Aba[] =>
  lugares.flatMap((h) => TODAS.filter((t) => t.href === h && canOpenPath(role, h)));

/**
 * Barra do Duet: o campo de conversa em cima, as abas embaixo e o Financeiro num círculo à direita. Rolando para baixo,
 * tudo vira uma linha só (a aba atual num círculo e o campo ao lado); escrevendo, as abas saem e o campo sobe com o teclado.
 */
export function Barra({ role }: { role: Role }) {
  const pathname = usePathname();
  const { t: tm, label } = useNavText();
  const raiz = ehRaiz(pathname);
  const novas = contarNovas(useConversa());
  const [rolo, setRolo] = useState<Encolhe>({ y: 0, mini: !raiz });
  const [escrevendo, setEscrevendo] = useState(false);
  const [mais, setMais] = useState(false);
  const botaoMais = useRef<HTMLButtonElement>(null);
  const abas = doLugar(ABAS, role);
  const circulo = doLugar(CIRCULOS, role)[0];
  const atual = abas.findIndex((t) => isNavActive(pathname, t.href));
  const dock = escrevendo ? "escrevendo" : rolo.mini && !mais ? "mini" : undefined;

  // Trocou de tela: a barra começa do jeito da tela nova (ajuste durante a renderização, sem piscar)
  const [tela, setTela] = useState(pathname);
  if (tela !== pathname) {
    setTela(pathname);
    setRolo({ y: 0, mini: !raiz });
    setMais(false);
  }

  useEffect(() => {
    const rolou = () => {
      // Menu aberto: quem rola é o palco, e a janela fica em zero
      if (document.documentElement.dataset.palco) return;
      // Na conversa quem rola é a fala nova: o campo e as abas ficam onde estão
      if (pathname === "/conversa") return;
      // O elástico do iPhone passa do fim da página e volta: não conta como subir
      const fim = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.min(Math.max(window.scrollY, 0), Math.max(fim, 0));
      setRolo((s) => encolhe(s, y, raiz));
    };
    window.addEventListener("scroll", rolou, { passive: true });
    return () => window.removeEventListener("scroll", rolou);
  }, [raiz, pathname]);

  // O que flutua acima da barra (Últimas ações, Hoje do Calendário) desce junto quando ela recolhe
  useLayoutEffect(() => {
    const h = document.documentElement;
    if (dock) h.dataset.dock = dock;
    else delete h.dataset.dock;
    return () => void delete h.dataset.dock;
  }, [dock]);

  const fechar = useCallback(() => {
    setMais(false);
    botaoMais.current?.focus({ preventScroll: true });
  }, []);

  const link = (t: Aba, extra?: { circulo?: boolean; k?: number }) => {
    const on = isNavActive(pathname, t.href);
    return (
      <Link
        key={t.href}
        href={t.href}
        aria-label={t.href === "/conversa" && novas ? `${label(t.href)}, ${novas === 1 ? "1 novidade" : `${novas} novidades`}` : label(t.href)}
        aria-current={on ? "page" : undefined}
        data-circulo={extra?.circulo ? "" : undefined}
        className={extra?.circulo ? "duet-vidro duet-circulo" : "duet-ab"}
        style={{ "--k": extra?.k ?? 0 } as React.CSSProperties}
        onClick={(e) => {
          if (pathname !== t.href) return;
          // Já está aqui: o toque sobe a tela até o topo
          e.preventDefault();
          const reduz = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
          window.scrollTo({ top: 0, behavior: reduz ? "auto" : "smooth" });
        }}
      >
        {t.icon(on)}
        {t.href === "/conversa" && novas ? (
          <i className="duet-conta" aria-hidden="true">
            {novas > 9 ? "9+" : novas}
          </i>
        ) : null}
        {extra?.circulo ? null : <small aria-hidden="true">{t.href === "/meu-caixa" ? tm("curto.caixa") : label(t.href)}</small>}
      </Link>
    );
  };

  return (
    <div
      className="duet-barra"
      data-testid="duet-barra"
      data-dock={dock}
      data-mais={mais || undefined}
      data-sem-circulo={circulo ? undefined : ""}
      data-fora={atual < 0 || undefined}
      style={{ "--q": abas.length, "--i": Math.max(atual, 0) } as React.CSSProperties}
    >
      <div className="duet-nevoa-baixo" aria-hidden="true" />
      <nav aria-label={tm("barra.navegacao")} data-mover="barra" data-testid="duet-nav" inert={dock !== undefined}>
        <div className="duet-vidro duet-nav">
          <span className="duet-lente" aria-hidden="true" />
          {abas.map((t, k) => link(t, { k }))}
        </div>
        {circulo ? link(circulo, { circulo: true }) : null}
      </nav>
      {dock === "mini" ? (
        <button
          type="button"
          className="duet-abre"
          aria-label="Mostrar as abas"
          onClick={() => setRolo((s) => ({ y: Math.max(window.scrollY, s.y), mini: false }))}
        >
          {/* Dentro de uma tela que não é aba, o círculo mostra a grade */}
          {atual < 0 ? svg(<path d="M5 8h14M5 12h14M5 16h14" />) : null}
        </button>
      ) : null}
      <Campo
        role={role}
        aoFocar={(on) => {
          setEscrevendo(on);
          if (on) setMais(false);
        }}
        esquerda={
          <button
            ref={botaoMais}
            type="button"
            className="duet-mais"
            aria-label="Criar"
            aria-expanded={mais}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => setMais((v) => !v)}
          >
            <Icon name="plus" size={24} />
          </button>
        }
      />
      <Reserva fallback={null}>
        <Leque role={role} aberto={mais} fechar={fechar} />
      </Reserva>
    </div>
  );
}

/** A aba laranja na borda, só nas telas da barra. Fora dela no HTML: a barra tem o próprio plano. */
export function AbaLaranja() {
  const raiz = ehRaiz(usePathname());
  const pendencias = useCasca().menu?.pendencias ?? 0;
  return raiz ? (
    <Reserva fallback={null}>
      <Gaveta pendencias={pendencias} />
    </Reserva>
  ) : null;
}
