import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

/**
 * Fora do grupo (app) não há `loading.tsx` acima desta página: sem esta fronteira de Suspense o `connection()` da
 * página trava o `next build` (prerender bloqueado). Folha em branco no formato da tabela enquanto os números chegam.
 */
export default function Loading() {
  return (
    <main className="mx-auto grid max-w-4xl gap-5 px-6 py-8">
      <LoadingRegion label="Preparando a impressão">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="mb-4 h-16" />
        <Skeleton className="h-72" />
      </LoadingRegion>
    </main>
  );
}
