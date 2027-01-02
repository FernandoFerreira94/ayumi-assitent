import { Suspense } from "react";
import { getMenuData } from "@/components/nav/menu-data";
import { Topo } from "./Topo";

async function TopoComDados() {
  const m = await getMenuData();
  return m.duet ? <Topo role={m.role} userName={m.userName} /> : null;
}

/** A moldura do topo entra na primeira pintura (o CSS só a mostra no aparelho com a chave); os dados chegam depois. */
export function TopoSlot() {
  return (
    <Suspense
      fallback={
        <div className="duet-topo" aria-hidden="true">
          <div className="duet-nevoa" />
          <span className="duet-vidro duet-redondo duet-esq" />
          <span className="duet-ilha" />
          <span className="duet-vidro duet-dir w-24" />
        </div>
      }
    >
      <TopoComDados />
    </Suspense>
  );
}
