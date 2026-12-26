"use client";

import { GlassFill } from "@/components/ui/GlassFill";
import { Icon, tintColor, type IconName, type Tint } from "@/components/ui/Icon";
import { MESSAGE_NAME } from "./center";
import type { MessageKey } from "./core";

const ICON: Record<MessageKey, IconName> = {
  booking: "calendar",
  first: "bell",
  second: "clock",
  replies: "chat",
  deposit: "pix",
  reschedule: "reschedule",
  cancel: "close",
};

/**
 * Uma mensagem automática no Liquid Control Tile (prancha 5), como na central de controle do iPhone: a bolinha liga e
 * desliga, o nome abre o texto. A cor da bolinha é a do grupo. `fixa` (2º aviso) não tem texto próprio: o bloco inteiro é a chave.
 */
export function MessageTile({
  k,
  on,
  busy,
  tint,
  quando,
  previa,
  fixa,
  larga,
  onOpen,
  onToggle,
}: {
  k: MessageKey;
  on: boolean;
  busy: boolean;
  tint: Tint;
  /** "3 h antes": aqui entra só "3 h", porque o grupo já diz "Antes do horário". */
  quando: string;
  previa: string;
  fixa: boolean;
  /** Sozinha no grupo: ocupa a linha toda. */
  larga: boolean;
  onOpen: () => void;
  onToggle: (on: boolean) => void;
}) {
  const chave = {
    type: "button" as const,
    role: "switch",
    "aria-checked": on,
    "aria-label": `${MESSAGE_NAME[k]} ativa`,
    "aria-busy": busy,
    disabled: busy,
    onClick: () => onToggle(!on),
  };
  const bolha = busy ? <span className="spin" aria-hidden="true" /> : <Icon name={ICON[k]} size={20} />;
  const cor = on ? { background: tintColor(tint) } : undefined;
  const texto = (
    <span className="min-w-0 flex-1">
      <span className="bloco-nome">{MESSAGE_NAME[k]}</span>
      <span className="bloco-estado">
        {on ? "Ligada" : "Desligada"}
        {on && quando ? ` · ${quando.replace(" antes", "")}` : ""}
      </span>
      <span className={larga ? "bloco-previa" : "bloco-previa hidden md:block"}>
        {on ? previa : "O cliente não recebe"}
      </span>
    </span>
  );
  const bloco = `bloco-chave ${larga ? "col-span-full" : ""}`;
  if (fixa)
    return (
      <li className="contents">
        <button {...chave} data-glass-host="" className={bloco}>
          <GlassFill kind="clear" />
          <span aria-hidden="true" className="bloco-bolha" data-on={on || undefined} style={cor}>
            {bolha}
          </span>
          {texto}
        </button>
      </li>
    );
  return (
    <li data-glass-host="" className={bloco}>
      <GlassFill kind="clear" parado />
      <button {...chave} className="bloco-bolha" data-on={on || undefined} style={cor}>
        {bolha}
      </button>
      <button type="button" onClick={onOpen} aria-label={`Editar ${MESSAGE_NAME[k]}`} className="bloco-texto">
        {texto}
        <Icon name="chevronRight" size={16} />
      </button>
    </li>
  );
}
