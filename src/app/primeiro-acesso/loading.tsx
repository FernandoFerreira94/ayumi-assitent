import { PalcoEspera } from "@/components/entrada/PalcoEspera";

// A página lê sessão e banco; com cacheComponents, sem este limite de Suspense o build falha no prerender.
export default function Loading() {
  return (
    <main>
      <PalcoEspera rotulo="Carregando o primeiro acesso" />
    </main>
  );
}
