"use client";

import { Dica } from "@/components/ui/Dica";
import { Icon } from "@/components/ui/Icon";
import { openSearch } from "@/features/search/open";

/** Lupa do topo: abre a busca de funcionalidades. Mesma casca de vidro do sino. */
export function SearchButton() {
  return (
    <Dica text="Buscar (Ctrl K)">
      <button
        type="button"
        onClick={() => openSearch()}
        aria-label="Buscar no Bubbly"
        title="Buscar no Bubbly (Ctrl K)"
        className="btn-glass grid size-11 shrink-0 place-content-center rounded-full"
      >
        <Icon name="search" size={22} />
      </button>
    </Dica>
  );
}
