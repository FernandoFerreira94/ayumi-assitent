"use client";

import { Icon } from "./Icon";
import { Vidro } from "./Vidro";

/**
 * Pílula de escolha em vidro: a marcada fica roxa com um visto (prancha 4). Só use em tela que já conferiu `useGlass()`.
 * `motor={false}`: só o CSS, para listas longas.
 */
export function ChipVidro({
  on,
  onClick,
  children,
  motor = true,
  radio = false,
  className = "",
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
  motor?: boolean;
  /** Uma escolha entre várias: o botão vira `role="radio"`. */
  radio?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role={radio ? "radio" : undefined}
      aria-checked={radio ? on : undefined}
      aria-pressed={radio ? undefined : on}
      onClick={onClick}
      data-glass-host={motor ? "" : undefined}
      className={`vidro ${on ? "vidro-roxo" : "vidro-claro"} chip-vidro ${className}`}
    >
      {motor ? <Vidro roxo={on} /> : null}
      {on ? <Icon name="check" size={16} /> : null}
      {children}
    </button>
  );
}
