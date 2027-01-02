"use client";

import { useEffect, useRef, useState } from "react";
import { estadoDaLinha } from "./pendencias";
import { SECTIONS, type SectionKey } from "./sections";
import { RowContent } from "./SettingsList";
import type { SettingsLine } from "./summary";
import { useTranslations } from "next-intl";

/**
 * Conexões em acordeão: cada linha diz o estado e, ao tocar, abre ali mesmo o cartão de conectar (sem trocar de
 * página). Um aberto por vez, escolhido por quem usa. O cartão só monta na primeira abertura, então nada consulta o
 * WhatsApp nem o aparelho antes de a dona pedir. As telas de cada seção continuam existindo para links diretos.
 */
export function ConnectionsAccordion({
  lines,
  bodies,
  open,
  onOpen,
}: {
  lines: SettingsLine[];
  bodies: Partial<Record<SectionKey, React.ReactNode>>;
  open: SectionKey | null;
  onOpen: (key: SectionKey | null) => void;
}) {
  const [mounted, setMounted] = useState<ReadonlySet<SectionKey>>(new Set());
  const items = useRef(new Map<SectionKey, HTMLLIElement>());
  const t = useTranslations("ajustes");
  if (open && !mounted.has(open)) setMounted(new Set(mounted).add(open));

  // Depois da animação, traz o cartão aberto para a tela (no celular ele pode abrir abaixo da dobra)
  useEffect(() => {
    if (!open) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(
      () => items.current.get(open)?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }),
      reduce ? 0 : 320,
    );
    return () => window.clearTimeout(id);
  }, [open]);

  return (
    <ul aria-label={t("abas.conexoes")} className="linhas-soltas">
      {lines.map((l) => {
        const s = SECTIONS[l.section];
        const isOpen = open === l.section;
        const panel = `conexao-${l.section}`;
        return (
          <li
            key={l.section}
            ref={(el) => {
              if (el) items.current.set(l.section, el);
              else items.current.delete(l.section);
            }}
            className="scroll-mb-28 scroll-mt-4"
          >
            <h3>
              <button
                type="button"
                id={`ajuste-${l.section}`}
                aria-expanded={isOpen}
                aria-controls={panel}
                onClick={() => onOpen(isOpen ? null : l.section)}
                className="linha-solta"
              >
                <RowContent
                  grande
                  icon={s.icon}
                  tint={s.tint}
                  title={t(`secoes.${l.section}`)}
                  status={estadoDaLinha(l) || "\u00a0"}
                  tone={l.badge?.tone}
                  aberta={isOpen}
                />
              </button>
            </h3>
            <div
              id={panel}
              role="region"
              aria-labelledby={`ajuste-${l.section}`}
              inert={!isOpen}
              className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
            >
              <div className="min-h-0 overflow-hidden">
                {mounted.has(l.section) ? <div className="conexao-corpo grid gap-3 pb-3">{bodies[l.section]}</div> : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
