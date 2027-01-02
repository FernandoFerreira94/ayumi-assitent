"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { lazy, useLayoutEffect, useRef } from "react";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { canOpenPath } from "@/features/team/access";
import type { Role } from "@/features/team/permissions";
import { useGlass } from "@/features/glass/useGlass";
import { useIsWide, useMediaQuery } from "@/lib/use-media";
import { isNavActive } from "./nav-items";
import { svg, TABS } from "./tabs";
import { Reserva } from "@/components/ui/Reserva";
import { useNavText } from "./useNavText";

// Vidro só com a chave da conta: quem não tem não baixa o motor
const BarGlass = lazy(() => import("./BarGlass"));
const MaisAcoes = lazy(() => import("./MaisAcoes"));
const PassaTela = lazy(() => import("./PassaTela"));

/**
 * Barra de vidro flutuante no estilo do iOS 26: pílula translúcida com as abas e uma lente lavanda que
 * desliza com mola até a aba atual, que mostra o nome embaixo do ícone; o + fica num botão redondo à parte (é ação, não aba). Em vidro, ele abre em leque as três coisas de criar.
 * O menu lateral continua no avatar do topo. Tocar de novo na aba atual sobe ao topo.
 */
export function TabBar({ role = "owner" }: { role?: Role }) {
  const { t: tm, label } = useNavText();
  const pathname = usePathname();
  const pill = useRef<HTMLDivElement>(null);
  const opaque = useMediaQuery("(prefers-reduced-transparency: reduce), (prefers-contrast: more)");
  const glass = useGlass() && !opaque;
  const abas = TABS.filter((t) => canOpenPath(role, t.href));
  // Só no Painel: no Calendário e em Clientes o dedo de lado já troca o período e abre as ações da linha
  const largo = useIsWide();
  const proxima = glass && !largo && pathname === "/agenda" ? abas[abas.findIndex((t) => t.href === "/agenda") + 1] : undefined;
  // Mede a aba atual e move a lente até ela (só transform/width, sem reflow da barra)
  useLayoutEffect(() => {
    const el = pill.current;
    if (!el) return;
    const place = () => {
      const cur = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (!cur) {
        el.dataset.lens = "off";
        return;
      }
      const a = el.getBoundingClientRect();
      const b = cur.getBoundingClientRect();
      el.style.setProperty("--lens-x", `${b.left - a.left}px`);
      el.style.setProperty("--lens-w", `${b.width}px`);
      // Primeira medida entra sem animar; as seguintes deslizam
      el.dataset.lens = el.dataset.lens ? "on" : "init";
      if (el.dataset.lens === "init") requestAnimationFrame(() => (el.dataset.lens = "on"));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [pathname, role]);

  const mais = (
    <button
      type="button"
      className="tab-act"
      aria-label={tm("barra.novo")}
      onClick={() => openNewAppointment()}
    >
      {svg(<path d="M12 5v14M5 12h14" />)}
    </button>
  );

  return (
    <nav className="tabbar" aria-label={tm("barra.navegacao")}>
      {proxima ? (
        <Reserva fallback={null}>
          <PassaTela href={proxima.href} nome={label(proxima.href)} icone={proxima.icon(false)} />
        </Reserva>
      ) : null}
      <div ref={pill} className="tab-pill" data-glass-host={glass || undefined}>
        {glass ? (
          <Reserva fallback={null}>
            <BarGlass />
          </Reserva>
        ) : null}
        <span className="tab-lens" aria-hidden="true" />
        <ul>
          {abas.map((t) => {
            const on = isNavActive(pathname, t.href);
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-label={label(t.href)}
                  aria-current={on ? "page" : undefined}
                  className="tab-link"
                  onClick={(e) => {
                    if (!on) return;
                    // Já está aqui: o toque sobe a tela até o topo
                    e.preventDefault();
                    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
                  }}
                >
                  {/* key muda ao ativar: o ícone remonta e a animação de "pop" roda de novo */}
                  <span key={on ? "on" : "off"} className="tab-icon">
                    {t.icon(on)}
                  </span>
                  {on && (
                    <span className="tab-label" aria-hidden="true">
                      {t.href === "/meu-caixa" ? tm("curto.caixa") : label(t.href)}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      {glass ? (
        <Reserva fallback={mais}>
          <MaisAcoes />
        </Reserva>
      ) : (
        mais
      )}
    </nav>
  );
}
