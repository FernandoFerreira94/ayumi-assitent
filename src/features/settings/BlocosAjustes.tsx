"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { GlassFill } from "@/components/ui/GlassFill";
import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { useGlass } from "@/features/glass/useGlass";

/** A lista de um grupo de Ajustes: no vidro, blocos lado a lado; sem ele, o cartão de linhas de sempre. */
export function GrupoAjustes({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className={useGlass() ? "blocos" : "glass divide-y divide-line overflow-hidden rounded-[1.4rem]"}>{children}</ul>
  );
}

/** Miolo de um bloco: ícone, nome e estado. */
export function BlocoMiolo({
  icon,
  tint,
  title,
  status,
  selo,
}: {
  icon: IconName;
  tint: Tint;
  title: string;
  status: string;
  selo?: ReactNode;
}) {
  return (
    <>
      <IconTile name={icon} tint={tint} />
      <span className="grid min-w-0 flex-1 justify-items-start">
        <span className="bloco-nome">{title}</span>
        <span className="bloco-estado line-clamp-2">{status}</span>
        {selo}
      </span>
    </>
  );
}

/** Linha de Ajustes que é um link; `children` é o miolo de linha, usado sem o vidro. */
export function LinhaAjuste({
  id,
  href,
  bloco,
  children,
}: {
  id: string;
  href: string;
  bloco: ReactNode;
  children: ReactNode;
}) {
  const glass = useGlass();
  return (
    <li className={glass ? "contents" : undefined}>
      <Link
        id={id}
        href={href}
        data-glass-host={glass ? "" : undefined}
        className={glass ? "bloco-chave" : "flex min-h-16 items-center gap-3 px-4 py-3 active:bg-soft"}
      >
        {glass ? (
          <>
            <GlassFill kind="clear" parado />
            {bloco}
          </>
        ) : (
          children
        )}
      </Link>
    </li>
  );
}
