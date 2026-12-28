"use client";

import { useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { MASCOT_GROUPS, MASCOTS, NOVOS, type MascotKind } from "@/components/brand/mascots";
import { useGlassPreview } from "@/features/glass/useGlass";
import type { Segment } from "./schema";
import { suggestedTab } from "./mascot-suggest";
import { Aba, Abas } from "@/components/ui/Abas";

type Tab = (typeof MASCOT_GROUPS)[number]["id"];
const DEFAULT = MASCOTS[0];

/**
 * Escolha do mascote: a Bolha em destaque e o resto nas abas Masculino, Feminino e Animais.
 * Usado em Meu perfil (MascotPicker) e na tela "Seu assistente" do primeiro acesso.
 */
export function MascotChooser({
  current,
  onPick,
  segments,
}: {
  current: MascotKind;
  onPick: (kind: MascotKind) => void;
  /** Segmentos do salão: escolhem a aba inicial quando a pessoa ainda está com a Bolha. */
  segments?: readonly Segment[];
}) {
  const [tab, setTab] = useState<Tab>(() => suggestedTab(current, segments));
  const previa = useGlassPreview();
  const shown = MASCOTS.filter((m) => m.group === tab && (previa || m.id === current || !NOVOS.includes(m.id)));
  return (
    <div className="w-full">
      <MascotOption m={DEFAULT} current={current} onPick={onPick} wide />
      <Abas
        papel="tablist"
        label="Categoria"
        value={tab}
        antes="glass mt-4 grid grid-cols-3 gap-1 rounded-full p-1"
        className="mt-4 grid grid-cols-3"
      >
        {MASCOT_GROUPS.map((g) => (
          <Aba
            key={g.id}
            on={tab === g.id}
            role="tab"
            id={`mascot-tab-${g.id}`}
            aria-selected={tab === g.id}
            aria-controls="mascot-panel"
            onClick={() => setTab(g.id)}
            antes={`min-h-11 rounded-full px-2 text-sm font-bold transition-colors duration-200 ${
              tab === g.id ? "bg-primary text-on-primary shadow-sm" : "text-muted"
            }`}
            className="px-2 text-sm"
          >
            {g.name}
          </Aba>
        ))}
      </Abas>
      <ul
        id="mascot-panel"
        role="tabpanel"
        aria-labelledby={`mascot-tab-${tab}`}
        className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4"
      >
        {shown.map((m) => (
          <li key={m.id}>
            <MascotOption m={m} current={current} onPick={onPick} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function MascotOption({
  m,
  current,
  onPick,
  wide = false,
}: {
  m: (typeof MASCOTS)[number];
  current: MascotKind;
  onPick: (kind: MascotKind) => void;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(m.id)}
      aria-pressed={m.id === current}
      className={`w-full rounded-3xl border-2 border-transparent px-1 py-2 aria-pressed:border-primary aria-pressed:bg-soft ${
        wide ? "flex items-center gap-3 px-3 text-left" : "grid justify-items-center gap-1"
      }`}
    >
      {/* data-mascot só na prévia: cada um aparece com as próprias cores */}
      <span data-mascot={m.id}>
        <Mascot kind={m.id} size={wide ? 52 : 60} season={null} />
      </span>
      {wide ? (
        <span className="grid">
          <b className="text-base">{m.name}</b>
          <span className="text-sm font-semibold text-muted">Padrão do Bubbly · {m.tag.split(", ")[0]}</span>
        </span>
      ) : (
        <span className="flex items-center gap-1 text-xs font-bold">
          <i aria-hidden="true" className="size-2.5 rounded-full" style={{ background: m.primary }} />
          {m.name}
        </span>
      )}
    </button>
  );
}
