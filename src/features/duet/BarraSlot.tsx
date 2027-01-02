import { Suspense } from "react";
import { getMenuData } from "@/components/nav/menu-data";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { AbaLaranja, Barra } from "./Barra";

async function BarraComDados() {
  const m = await getMenuData();
  if (!m.duet) return null;
  return (
    <LocaleProvider>
      <Barra role={m.role} />
      <AbaLaranja />
    </LocaleProvider>
  );
}

/** A moldura da barra entra na primeira pintura (o CSS só a mostra no aparelho com a chave); as abas de cada papel chegam depois. */
export function BarraSlot() {
  return (
    <Suspense
      fallback={
        <div className="duet-barra" aria-hidden="true">
          <div className="duet-nevoa-baixo" />
          <div className="duet-vidro duet-nav" />
          <div className="duet-vidro duet-circulo" />
          <div className="duet-vidro duet-campo" />
        </div>
      }
    >
      <BarraComDados />
    </Suspense>
  );
}
