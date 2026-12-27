"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { TabLabel, TabMark, TabsLens } from "@/components/ui/TabsLens";

type Aba = { id: string; href: string; children: ReactNode };

/**
 * Abas de vidro que são links (cada uma carrega a própria página). A gota só obedece ao toque quando as
 * opções têm `role="tab"`, e a marca muda na hora, sem esperar o servidor. `nav` por fora dá o nome.
 */
export function AbasLink({ active, abas, className = "" }: { active: string; abas: Aba[]; className?: string }) {
  // Vale só enquanto a página antiga está na tela: quando `active` muda, o toque é esquecido
  const [toque, setToque] = useState<{ de: string; para: string } | null>(null);
  const marcada = toque?.de === active ? toque.para : active;
  return (
    <div role="tablist" data-glass-host className={`abas-vidro relative isolate ${className}`}>
      <TabsLens value={marcada} />
      {abas.map((a) => (
        <Link
          key={a.id}
          role="tab"
          href={a.href}
          scroll={false}
          aria-selected={marcada === a.id}
          aria-current={active === a.id ? "page" : undefined}
          onClick={() => setToque({ de: active, para: a.id })}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 px-2 text-base"
        >
          <TabMark on={marcada === a.id} />
          <TabLabel>{a.children}</TabLabel>
        </Link>
      ))}
    </div>
  );
}
