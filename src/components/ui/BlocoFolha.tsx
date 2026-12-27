"use client";

import { useState, type ReactNode } from "react";
import { GlassFill } from "@/components/ui/GlassFill";
import { useGlass } from "@/features/glass/useGlass";
import { BlocoMiolo } from "@/features/settings/BlocosAjustes";
import { Sheet } from "@/features/whatsapp/Sheet";
import type { IconName, Tint } from "@/components/ui/Icon";

/** No vidro, um cartão grande vira um bloco (nome e estado) que abre o conteúdo numa folha. Sem vidro, fica como é. */
export function BlocoFolha({
  icon,
  tint,
  nome,
  estado,
  children,
}: {
  icon: IconName;
  tint: Tint;
  nome: string;
  estado: string;
  children: ReactNode;
}) {
  const [aberta, setAberta] = useState(false);
  if (!useGlass()) return children;
  return (
    <>
      <button
        type="button"
        data-glass-host=""
        aria-haspopup="dialog"
        onClick={() => setAberta(true)}
        className="bloco-chave h-full w-full"
      >
        <GlassFill kind="clear" parado />
        <BlocoMiolo icon={icon} tint={tint} title={nome} status={estado} />
      </button>
      <Sheet open={aberta} title={nome} onClose={() => setAberta(false)} actions={null}>
        <div className="folha-bloco">{children}</div>
      </Sheet>
    </>
  );
}

/** Junta os blocos das Mensagens em duas colunas; sem vidro, um cartão embaixo do outro, como antes. */
export function Blocos({ children }: { children: ReactNode }) {
  return <div className={useGlass() ? "blocos" : "contents"}>{children}</div>;
}
