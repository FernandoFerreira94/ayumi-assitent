"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { TabLabel, TabMark, TabsLens } from "./TabsLens";

/**
 * Trilho de abas ou de "um de poucos" (prancha 16). Sem a chave, as classes de `antes`; com ela, a gota de vidro corre
 * até a opção tocada. `value` identifica a marcada. Em trilho que rola de lado use pílulas (`.escolha`), não isto.
 */
export function Abas({
  papel,
  label,
  labelledBy,
  value,
  antes,
  className = "flex",
  children,
}: {
  /** Sem papel: o grupo com nome já está em volta */
  papel?: "tablist" | "radiogroup" | "group" | "navigation";
  label?: string;
  labelledBy?: string;
  value: string;
  /** Classes do trilho no tema atual */
  antes: string;
  /** Disposição do trilho em vidro: "flex", "grid grid-cols-2"… */
  className?: string;
  children: ReactNode;
}) {
  const glass = useGlass();
  return (
    <div
      role={papel}
      aria-label={label}
      aria-labelledby={labelledBy}
      data-glass-host={glass || undefined}
      className={glass ? `abas-vidro relative isolate ${className}` : antes}
    >
      <TabsLens value={value} />
      {children}
    </div>
  );
}

/** Classes de uma opção que não é `<button>` (link, `<label>`): com a chave, as da gota. */
export const useAbaClass = (antes: string, vidro = "") => (useGlass() ? `aba-vidro ${vidro}` : antes);

/** O que vai dentro da opção: a marca da gota e o rótulo por cima dela. */
export function AbaRotulo({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <>
      <TabMark on={on} />
      <TabLabel>{children}</TabLabel>
    </>
  );
}

/** Uma opção do trilho. O papel e o `aria-*` de marcada vêm de quem usa. */
export function Aba({
  on,
  antes,
  className = "",
  children,
  ...button
}: {
  on: boolean;
  /** Classes da opção no tema atual */
  antes: string;
  /** Extra só no vidro (largura, texto) */
  className?: string;
  children: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className">) {
  const cls = useAbaClass(antes, className);
  return (
    <button type="button" {...button} className={cls}>
      <AbaRotulo on={on}>{children}</AbaRotulo>
    </button>
  );
}
