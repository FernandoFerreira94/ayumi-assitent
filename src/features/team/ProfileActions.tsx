"use client";

import Link from "next/link";
import { lazy, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { Botao } from "@/components/ui/Botao";
import { useGlass } from "@/features/glass/useGlass";
import { handoffUrl } from "@/features/messaging/AppHandoff";
import { useIsWide } from "@/lib/use-media";
import type { TeamMember } from "./ProfessionalSheet";
import { Reserva } from "@/components/ui/Reserva";

const GlassActions = lazy(() => import("./ProfileGlass").then((m) => ({ default: m.GlassActions })));
const soft =
  "flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-surface/90 px-4 font-bold text-primary-text shadow-sm";
const item = "flex min-h-11 w-full items-center gap-2.5 rounded-2xl px-3 text-left text-sm font-bold";

/** "Mais": o que se usa pouco. Fica dentro da ficha; o Esc daqui não fecha a folha (ver `TeamList`). */
function MoreMenu({ first, gestao, onDeactivate }: { first: string; gestao: boolean; onDeactivate: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = () => Array.from(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Tab") return setOpen(false);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    list[(at + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  }

  return (
    <div ref={root} className="relative min-w-0 flex-1">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={soft}
      >
        <Icon name="more" size={18} />
        Mais
      </button>
      {open ? (
        <div
          role="menu"
          data-pro-menu=""
          onKeyDown={onKeyDown}
          className="absolute right-0 top-full z-10 mt-2 grid w-max min-w-full max-w-72 rounded-3xl border border-line bg-surface p-1.5 shadow-lg"
        >
          {gestao ? (
            <Link role="menuitem" href="/gestao" className={item}>
              <Icon name="forecast" size={18} />
              Ver na Gestão
            </Link>
          ) : null}
          <button
            data-ajuda="desativar-profissional"
            type="button"
            role="menuitem"
            className={`${item} text-fail`}
            onClick={() => {
              setOpen(false);
              onDeactivate();
            }}
          >
            <Icon name="userX" size={18} />
            <span className="truncate">Desativar {first}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Ações da ficha: agendar com a pessoa, falar no WhatsApp e o resto em "Mais". */
export function ProfileActions({
  t,
  activeCount,
  onBook,
  onDeactivate,
}: {
  t: TeamMember;
  activeCount: number;
  onBook: () => void;
  onDeactivate: () => void;
}) {
  const desktop = useIsWide();
  const glass = useGlass();
  const first = t.name.split(" ")[0]!;
  const owner = t.role === "owner";
  const digits = t.phone?.replace(/\D/g, "");

  if (!t.active)
    return owner ? null : (
      <Botao type="button" onClick={onDeactivate} className={soft}>
        Reativar {first}
      </Botao>
    );

  const plain = (
    <div className="grid gap-2">
      <Botao type="button" onClick={onBook} className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold">
        <Icon name="calendar" size={18} />
        Agendar
      </Botao>
      {owner ? null : (
        <div className="flex gap-2">
          {digits ? (
            <a href={handoffUrl(digits, "", desktop)} target="_blank" rel="noopener noreferrer" className={`${soft} flex-1`}>
              <Icon name="chat" size={18} />
              WhatsApp
            </a>
          ) : null}
          <MoreMenu first={first} gestao={activeCount >= 2} onDeactivate={onDeactivate} />
        </div>
      )}
    </div>
  );

  if (!glass) return plain;
  return (
    <Reserva fallback={plain}>
      <GlassActions
        first={first}
        owner={owner}
        whatsapp={digits ? handoffUrl(digits, "", desktop) : null}
        gestao={activeCount >= 2}
        onBook={onBook}
        onDeactivate={onDeactivate}
      />
    </Reserva>
  );
}
