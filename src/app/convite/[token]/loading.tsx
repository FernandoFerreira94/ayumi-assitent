import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";

// A página lê o convite e a sessão; com cacheComponents, sem este limite de Suspense o build falha no prerender.
export default function Loading() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <LoadingRegion label="Carregando o convite">
        <Skeleton className="mx-auto mb-6 h-10 w-40" />
        <Skeleton className="mx-auto mb-3 h-7 w-64" />
        <Skeleton className="mb-6 h-4 w-full" />
        <Skeleton className="h-12 rounded-full" />
      </LoadingRegion>
    </main>
  );
}
