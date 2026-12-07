import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

/**
 * Fora do grupo (app) não há `loading.tsx` acima desta página: sem esta fronteira de Suspense o `connection()` do
 * recibo trava o `next build` (prerender bloqueado). Folha em branco no formato do recibo enquanto os dados chegam.
 */
export default function Loading() {
  return (
    <main className="mx-auto grid max-w-2xl gap-5 px-6 py-8">
      <LoadingRegion label="Preparando o recibo">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-72" />
      </LoadingRegion>
    </main>
  );
}
