"use client";

import { Dica } from "@/components/ui/Dica";
import { BotaoTopo } from "@/components/ui/GrupoTopo";
import { Icon } from "@/components/ui/Icon";
import { openSearch } from "@/features/search/open";

/** Lupa do topo: abre a busca de funcionalidades. Mesma casca de vidro do sino. */
export function SearchButton() {
  return (
    <Dica text="Buscar (Ctrl K)">
      <BotaoTopo
        type="button"
        onClick={() => openSearch()}
        aria-label="Buscar no Bubbly"
        title="Buscar no Bubbly (Ctrl K)"
      >
        <Icon name="search" size={22} />
      </BotaoTopo>
    </Dica>
  );
}
